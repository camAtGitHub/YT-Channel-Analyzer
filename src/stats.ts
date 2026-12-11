// YT Channel Analyzer
// File: src/stats.ts
//
// Every statistic the analyzer shows, in one place and free of React so it
// can be tested on its own. Design notes:
//
// - Baselines are medians, not means. View counts are heavy tailed, so a
//   mean is dragged up by a few hits and most videos end up "below average".
// - Spread is measured with the MAD (median absolute deviation), so one odd
//   video can't inflate it and squash every other z-score.
// - Engagement is shrunk toward the channel's pooled rate in proportion to
//   how few views a video has (beta-binomial empirical Bayes), so a 12-view
//   video with 4 likes no longer reads as a 33% engagement superstar.
// - Anything that grows with age (views, comments per day) is compared with
//   videos of a similar age, not with the whole channel.
// - Hidden likes and disabled comments are NaN ("unknown"), not 0, and are
//   left out of every baseline that needs them.

export const DAY_MS = 86_400_000;

// Videos per age cohort; thinner log2 age buckets are merged with neighbours.
export const MIN_COHORT = 5;
// Floor applied to each ratio inside the Great Quality geometric mean, so one
// zero can't zero the whole score.
export const GREAT_QUALITY_EPS = 0.05;
// Videos below this many views are too noisy to fit or score as hidden gems.
export const HIDDEN_GEM_MIN_VIEWS = 100;
// Sustained Quality only judges videos at least this old.
export const SUSTAINED_MIN_DAYS = 180;

export interface RawVideo {
  id: string;
  title: string;
  publishedAt: string | Date;
  daysAgo: number; // fractional days since upload, at least one hour
  views: number;
  likes: number; // NaN when the channel hides likes
  comments: number; // NaN when comments are disabled
  duration: number;
  formattedDuration: string;
}

export interface ScoredVideo extends RawVideo {
  cpd: number;
  cpv: number;
  lpv: number;
  engagementRate: number; // raw (likes + comments) / views
  engShrunk: number; // engagement shrunk toward the channel rate
  cpdRatio: number; // vs median CPD of videos of similar age
  viewsRatio: number; // vs median views of videos of similar age
  cpvRatio: number; // vs channel median CPV
  lpvRatio: number; // vs channel median LPV
  engagementRatio: number; // shrunk engagement vs channel median
  zEngagement: number; // robust z of shrunk engagement
  qualityPercentile: number; // mid-rank percentile of shrunk engagement
  powerCpd: number; // comments / sqrt(days)
  greatQuality: number; // geometric mean of CPD, CPV and LPV ratios
  hiddenGemV2: number; // robust z of engagement left over after views
  sustainedQuality: number; // older videos out-drawing their age peers
}

export interface Baselines {
  medCpd: number;
  medViews: number;
  medEngagement: number; // median shrunk engagement
  engagementSpread: number; // MAD-based spread of shrunk engagement
  pooledEngagement: number; // all interactions / all views
  priorViews: number; // shrinkage strength, in views
  medCpv: number;
  medLpv: number;
  medPowerCpd: number;
  gemSlope: number; // fit of log(engagement) on log(views)
  gemIntercept: number;
  gemResidualMedian: number;
  gemResidualSpread: number;
}

export interface Analytics {
  videos: ScoredVideo[];
  baselines: Baselines;
  maxAge: number;
}

const finite = (x: number): boolean => Number.isFinite(x);

export const median = (xs: number[]): number => {
  const s = xs.filter(finite).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// Robust spread scaled to match a standard deviation on normal data. Falls
// back to the mean absolute deviation when more than half the values are
// identical (MAD would be 0), and returns 0 only when every value is equal.
export const robustSpread = (xs: number[], centre: number): number => {
  const d = xs.filter(finite).map((x) => Math.abs(x - centre));
  if (!d.length) return 0;
  const mad = median(d) * 1.4826;
  if (mad > 0) return mad;
  return (d.reduce((s, x) => s + x, 0) / d.length) * 1.2533;
};

export const robustZ = (x: number, centre: number, spread: number): number => {
  if (!finite(x)) return NaN;
  return spread > 0 ? (x - centre) / spread : 0;
};

// x / base, or NaN when either side is unknown or the base is not positive.
export const ratio = (x: number, base: number): number =>
  finite(x) && finite(base) && base > 0 ? x / base : NaN;

export const daysSince = (publishedAt: string | Date, now: Date): number => {
  const t = new Date(publishedAt).getTime();
  return Math.max((now.getTime() - t) / DAY_MS, 1 / 24);
};

// ISO 8601 durations, including streams longer than a day (P1DT2H3M4S).
export const parseDuration = (duration: string): number => {
  const match = (duration || '').match(
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i,
  );
  if (!match) return 0;
  const [, d, h, m, s] = match.map((x) => parseInt(x || '0', 10));
  return d * 86400 + h * 3600 + m * 60 + s;
};

// API counts arrive as strings and are missing when hidden or disabled.
export const parseCount = (x: unknown): number => {
  if (x === undefined || x === null || x === '') return NaN;
  const n = Number(x);
  return Number.isFinite(n) ? n : NaN;
};

export const ageBucket = (days: number): number =>
  Math.max(0, Math.floor(Math.log2(days + 1)));

// Assign each video to an age cohort: log2 buckets (<1 day, 1-3 days,
// 3-7 days, ... 1-2 years, 2-4 years ...), with thin buckets merged into the
// next older one so every cohort holds at least minSize videos.
export const ageCohorts = (days: number[], minSize = MIN_COHORT): number[] => {
  const buckets = days.map(ageBucket);
  const counts = new Map<number, number>();
  buckets.forEach((b) => counts.set(b, (counts.get(b) || 0) + 1));
  const keys = [...counts.keys()].sort((a, b) => a - b);
  const groupOf = new Map<number, number>();
  let group = 0;
  let size = 0;
  keys.forEach((k) => {
    groupOf.set(k, group);
    size += counts.get(k) || 0;
    if (size >= minSize) {
      group++;
      size = 0;
    }
  });
  // The oldest group may be left short: fold it into the one before.
  if (size > 0 && group > 0) {
    keys.forEach((k) => {
      if (groupOf.get(k) === group) groupOf.set(k, group - 1);
    });
  }
  return buckets.map((b) => groupOf.get(b) ?? 0);
};

const groupMedians = (values: number[], groups: number[]): Map<number, number> => {
  const byGroup = new Map<number, number[]>();
  values.forEach((v, i) => {
    const g = groups[i];
    if (!byGroup.has(g)) byGroup.set(g, []);
    byGroup.get(g)!.push(v);
  });
  return new Map([...byGroup].map(([g, xs]) => [g, median(xs)]));
};

// Mid-rank percentile: ties share the middle of their rank range, and the
// single best of n videos scores 100 * (n - 0.5) / n.
export const makePercentile = (values: number[]): ((x: number) => number) => {
  const sorted = values.filter(finite).sort((a, b) => a - b);
  const bound = (x: number, inclusive: boolean): number => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (inclusive ? sorted[mid] <= x : sorted[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return (x: number) => {
    if (!finite(x) || !sorted.length) return NaN;
    const below = bound(x, false);
    const atOrBelow = bound(x, true);
    return ((below + (atOrBelow - below) / 2) / sorted.length) * 100;
  };
};

// How many views' worth of evidence the channel rate counts for when
// shrinking a single video's engagement. Beta prior by method of moments:
// mean = pooled rate, variance = robust spread of rates among videos with
// enough views that their own sampling noise is negligible.
export const priorStrength = (
  rates: number[],
  views: number[],
  pooled: number,
  medViews: number,
): number => {
  const fallback = Math.min(Math.max(medViews, 10), 100_000);
  if (!(pooled > 0 && pooled < 1)) return fallback;
  const minViews = Math.max(medViews, 100);
  const solid = rates.filter((r, i) => finite(r) && views[i] >= minViews);
  if (solid.length < MIN_COHORT) return fallback;
  const tau = robustSpread(solid, median(solid));
  if (!(tau > 0)) return 100_000;
  const k = (pooled * (1 - pooled)) / (tau * tau) - 1;
  return Math.min(Math.max(k, 10), 100_000);
};

// Sort comparator, highest first; NaN and Infinity always sort last.
export const compareDesc = (a: number, b: number): number => {
  const av = finite(a) ? a : -Infinity;
  const bv = finite(b) ? b : -Infinity;
  if (av === bv) return 0;
  return bv > av ? 1 : -1;
};

export const computeAnalytics = (raw: RawVideo[]): Analytics => {
  const base = raw.map((v) => {
    const { views, likes, comments, daysAgo } = v;
    const cpd = comments / daysAgo;
    const cpv = finite(comments) ? (views > 0 ? comments / views : 0) : NaN;
    const lpv = finite(likes) ? (views > 0 ? likes / views : 0) : NaN;
    const engagementRate =
      finite(likes) && finite(comments)
        ? views > 0
          ? (likes + comments) / views
          : 0
        : NaN;
    return { ...v, cpd, cpv, lpv, engagementRate };
  });

  const views = base.map((v) => v.views);
  const medViews = median(views);

  // Shrink each video's engagement toward the channel's pooled rate.
  let interactions = 0;
  let viewSum = 0;
  base.forEach((v) => {
    if (finite(v.engagementRate) && v.views > 0) {
      interactions += v.likes + v.comments;
      viewSum += v.views;
    }
  });
  const pooled = viewSum > 0 ? interactions / viewSum : 0;
  const k = priorStrength(
    base.map((v) => v.engagementRate),
    views,
    pooled,
    medViews,
  );
  const engShrunk = base.map((v) =>
    finite(v.engagementRate)
      ? (v.likes + v.comments + k * pooled) / (v.views + k)
      : NaN,
  );

  const medEngagement = median(engShrunk);
  const engagementSpread = robustSpread(engShrunk, medEngagement);
  const percentile = makePercentile(engShrunk);

  // Age cohorts for metrics that grow with age.
  const groups = ageCohorts(base.map((v) => v.daysAgo));
  const cohortCpd = groupMedians(base.map((v) => v.cpd), groups);
  const cohortViews = groupMedians(views, groups);

  const medCpd = median(base.map((v) => v.cpd));
  const medCpv = median(base.map((v) => v.cpv));
  const medLpv = median(base.map((v) => v.lpv));
  const powerCpd = base.map((v) => v.comments / Math.sqrt(v.daysAgo));
  const medPowerCpd = median(powerCpd);

  const partial = base.map((v, i) => {
    const g = groups[i];
    return {
      ...v,
      engShrunk: engShrunk[i],
      cpdRatio: ratio(v.cpd, cohortCpd.get(g) ?? NaN),
      viewsRatio: ratio(v.views, cohortViews.get(g) ?? NaN),
      cpvRatio: ratio(v.cpv, medCpv),
      lpvRatio: ratio(v.lpv, medLpv),
      engagementRatio: ratio(engShrunk[i], medEngagement),
      zEngagement: robustZ(engShrunk[i], medEngagement, engagementSpread),
      qualityPercentile: percentile(engShrunk[i]),
      powerCpd: powerCpd[i],
    };
  });

  // Hidden gem: engagement left over after accounting for views. Fit
  // log(engagement) = a + b * log(views), then robust-z the residuals.
  const fit = partial.filter(
    (v) => v.views >= HIDDEN_GEM_MIN_VIEWS && v.engShrunk > 0,
  );
  let slope = 0;
  let intercept = NaN;
  if (fit.length >= MIN_COHORT) {
    const xs = fit.map((v) => Math.log(v.views));
    const ys = fit.map((v) => Math.log(v.engShrunk));
    const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
    const my = ys.reduce((s, y) => s + y, 0) / ys.length;
    let sxy = 0;
    let sxx = 0;
    xs.forEach((x, i) => {
      sxy += (x - mx) * (ys[i] - my);
      sxx += (x - mx) ** 2;
    });
    slope = sxx > 0 ? sxy / sxx : 0;
    intercept = my - slope * mx;
  }
  const residual = (v: { views: number; engShrunk: number }): number =>
    v.views >= HIDDEN_GEM_MIN_VIEWS && v.engShrunk > 0 && finite(intercept)
      ? Math.log(v.engShrunk) - (intercept + slope * Math.log(v.views))
      : NaN;
  const residuals = partial.map(residual);
  const residMedian = median(residuals);
  const residSpread = robustSpread(residuals, residMedian);

  const videos: ScoredVideo[] = partial.map((v, i) => {
    const greatQuality =
      finite(v.cpdRatio) && finite(v.cpvRatio) && finite(v.lpvRatio)
        ? Math.cbrt(
            Math.max(v.cpdRatio, GREAT_QUALITY_EPS) *
              Math.max(v.cpvRatio, GREAT_QUALITY_EPS) *
              Math.max(v.lpvRatio, GREAT_QUALITY_EPS),
          )
        : NaN;
    // A gem is under-watched by definition: only videos below their age
    // cohort's median views can score.
    const gemZ = robustZ(residuals[i], residMedian, residSpread);
    const hiddenGemV2 =
      finite(gemZ) && v.viewsRatio < 1 ? gemZ : finite(gemZ) ? 0 : NaN;
    const sustainedQuality =
      v.daysAgo >= SUSTAINED_MIN_DAYS &&
      finite(v.viewsRatio) &&
      finite(v.engagementRatio)
        ? Math.sqrt(v.viewsRatio * v.engagementRatio)
        : NaN;
    return { ...v, greatQuality, hiddenGemV2, sustainedQuality };
  });

  const ages = videos.map((v) => v.daysAgo);
  return {
    videos,
    baselines: {
      medCpd,
      medViews,
      medEngagement,
      engagementSpread,
      pooledEngagement: pooled,
      priorViews: k,
      medCpv,
      medLpv,
      medPowerCpd,
      gemSlope: slope,
      gemIntercept: intercept,
      gemResidualMedian: residMedian,
      gemResidualSpread: residSpread,
    },
    maxAge: ages.reduce((m, d) => (d > m ? d : m), 0),
  };
};

// ---------------------------------------------------------------------------
// Mega Score: weighted geometric mean of four channel-relative ratios.
//
// Every input is centred on 1 for a typical video (cohort or channel median),
// so a Mega Score of 1 means "typical for this channel". Unknown inputs
// (comments off, hidden likes, too young for Evergreen) are left out and the
// remaining weights renormalised, so a video is never punished for data the
// API doesn't give us.
// ---------------------------------------------------------------------------

export interface MegaWeights {
  discussion: number; // cpdRatio
  reach: number; // viewsRatio
  quality: number; // engagementRatio
  longevity: number; // sustainedQuality (videos 180+ days old only)
}

export const DEFAULT_WEIGHTS: MegaWeights = {
  discussion: 1,
  reach: 1,
  quality: 1,
  longevity: 1,
};

export const MAX_WEIGHT = 3;

// Floor for a zero ratio (e.g. no comments yet). Same floor as Great Quality:
// 0.001 let a single zero term drag a strong video to the bottom.
export const MEGA_SCORE_EPS = 0.05;

// Weights come from localStorage and from loaded files, so check them: any
// missing, non-numeric or out-of-range weight falls back to its default.
export const sanitizeWeights = (w: unknown): MegaWeights => {
  const src = (w && typeof w === 'object' ? w : {}) as Record<string, unknown>;
  const pick = (key: keyof MegaWeights): number => {
    const n = Number(src[key]);
    if (src[key] === null || src[key] === '' || !Number.isFinite(n)) {
      return DEFAULT_WEIGHTS[key];
    }
    return Math.min(MAX_WEIGHT, Math.max(0, n));
  };
  return {
    discussion: pick('discussion'),
    reach: pick('reach'),
    quality: pick('quality'),
    longevity: pick('longevity'),
  };
};

export const computeMegaScore = (
  v: Pick<
    ScoredVideo,
    'cpdRatio' | 'viewsRatio' | 'engagementRatio' | 'sustainedQuality'
  >,
  weights: MegaWeights,
): number => {
  const parts: Array<[number, number]> = [
    [v.cpdRatio, weights.discussion],
    [v.viewsRatio, weights.reach],
    [v.engagementRatio, weights.quality],
    [v.sustainedQuality, weights.longevity],
  ];
  const allZero = parts.every(([, w]) => !(w > 0));
  if (allZero) return 1;
  let logSum = 0;
  let totalWeight = 0;
  for (const [x, w] of parts) {
    if (!(w > 0) || !finite(x)) continue;
    logSum += w * Math.log(Math.max(x, MEGA_SCORE_EPS));
    totalWeight += w;
  }
  return totalWeight > 0 ? Math.exp(logSum / totalWeight) : NaN;
};
