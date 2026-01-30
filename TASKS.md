Understood. Architect mode engaged. Here's the design specification.

---

# Mega Score Implementation Design Document

## 1. Metric Selection Rationale

### The Correlation Problem

Your current metrics share mathematical dependencies:

| Metric | Numerator | Denominator | Correlation Risk |
|--------|-----------|-------------|------------------|
| CPV | comments | views | High with engagementRate |
| LPV | likes | views | High with engagementRate |
| engagementRate | likes + comments | views | Subsumes CPV and LPV |
| CPD | comments | days | Moderate with CPV (shares numerator) |
| viewsRatio | views | avgViews | Independent of engagement metrics |

### Recommended Four Dimensions

Select these four as they capture distinct signals:

1. **Discussion** → `cpdRatio`
   - Captures: "Are people actively talking about this?"
   - Why not CPV: CPD rewards sustained conversation over time, CPV just rewards comment density. A video people keep coming back to discuss is different from one that got a burst of comments.

2. **Reach** → `viewsRatio`  
   - Captures: "Did this spread beyond the typical audience?"
   - Independent of engagement rates entirely. A video can go viral with low engagement (clickbait) or have modest views with high engagement (niche quality).

3. **Quality** → `engagementRatio`
   - Captures: "Of people who watched, how many bothered to interact?"
   - Subsumes LPV and CPV intentionally - we want one "engagement per eyeball" signal, not three correlated ones.

4. **Longevity** → `sustainedQualityRatio` (new - see below)
   - Captures: "Is this evergreen content or a flash in the pan?"
   - Current `sustainedQuality` is absolute; needs normalization against channel average for ratio form.

### User-Facing Labels

Don't expose statistical jargon. Map to intuitive concepts:

| Internal Name | User Label | Tooltip Text |
|---------------|------------|--------------|
| discussion | "Discussion" | "How much conversation this video generates" |
| reach | "Virality" | "How widely this video spread compared to typical" |
| quality | "Engagement" | "How actively viewers interact with this video" |
| longevity | "Evergreen" | "How well this video holds up over time" |

---

## 2. Mathematical Specification

### Mega Score Formula

```
MegaScore = (D^w_d × R^w_r × Q^w_q × L^w_l) ^ (1 / (w_d + w_r + w_q + w_l))
```

Where:
- `D` = max(cpdRatio, ε)
- `R` = max(viewsRatio, ε)  
- `Q` = max(engagementRatio, ε)
- `L` = max(sustainedQualityRatio, ε)
- `ε` = 0.001 (floor to prevent zero/negative issues)
- `w_*` = user-configured weights (default 1.0 each)

### Why This Formula

**Geometric mean properties:**
- Scale invariant: doubling all inputs doubles output
- Penalizes imbalance: a video scoring [10, 10, 10, 10] beats [40, 1, 1, 1] even though arithmetic means are equal
- Handles ratios naturally: multiplying ratios is more meaningful than adding them

**Weight mechanics:**
- Weights act as exponents, not multipliers
- Weight of 2 means "this dimension counts twice as much"
- Weight of 0 means "ignore this dimension entirely"
- Normalization by sum of weights keeps scores comparable across weight configs

### Computing sustainedQualityRatio

Currently missing from codebase. Add during channel analysis:

```
avgSustainedQuality = mean(all videos' sustainedQuality)
sustainedQualityRatio = video.sustainedQuality / avgSustainedQuality
```

This must be computed alongside other channel averages in `analyzeChannel()`.

---

## 3. State Architecture

### New State Variables

```javascript
// Add to component state declarations
const [weights, setWeights] = useState({
  discussion: 1.0,
  reach: 1.0,
  quality: 1.0,
  longevity: 1.0
});
```

### Modified channelAverages Structure

```javascript
// Current structure
{
  avgCpd,
  avgViews,
  avgEngagement
}

// New structure
{
  avgCpd,
  avgViews,
  avgEngagement,
  avgSustainedQuality  // ADD THIS
}
```

### New Sort Option

Add to the sort dropdown:

```javascript
<option value="megaScore">⭐ Mega Score (Combined)</option>
```

Add to metrics object:

```javascript
megaScore: (v) => v.megaScore,
```

---

## 4. Computation Flow

### Where to Compute Mega Score

**Location**: Inside `enrichForSorting()` function

**Rationale**: This function already receives channel averages and processes all videos for sorting. Mega score depends on ratios which are computed here.

### Modified enrichForSorting Signature

```javascript
const enrichForSorting = (videos, avgCpd, avgViews, avgEngagement, avgSustainedQuality, maxAge, weights) => {
  // existing ratio computations...
  
  // ADD: sustainedQualityRatio
  const sustainedQualityRatio = avgSustainedQuality > 0 
    ? video.sustainedQuality / avgSustainedQuality 
    : 1;
  
  // ADD: megaScore computation
  const megaScore = computeMegaScore(
    cpdRatio, 
    viewsRatio, 
    engagementRatio, 
    sustainedQualityRatio, 
    weights
  );
  
  return {
    ...video,
    cpdRatio,
    viewsRatio,
    engagementRatio,
    sustainedQualityRatio,  // ADD
    megaScore,              // ADD
    // ... rest of existing properties
  };
};
```

### Pure Computation Function

Extract mega score logic into a pure function for clarity and testability:

```javascript
const computeMegaScore = (discussion, reach, quality, longevity, weights) => {
  const EPSILON = 0.001;
  
  // Floor all inputs to prevent zero/negative
  const d = Math.max(discussion, EPSILON);
  const r = Math.max(reach, EPSILON);
  const q = Math.max(quality, EPSILON);
  const l = Math.max(longevity, EPSILON);
  
  const { discussion: wd, reach: wr, quality: wq, longevity: wl } = weights;
  const totalWeight = wd + wr + wq + wl;
  
  // Handle edge case: all weights zero
  if (totalWeight === 0) return 1.0;
  
  // Weighted geometric mean
  const product = 
    Math.pow(d, wd) * 
    Math.pow(r, wr) * 
    Math.pow(q, wq) * 
    Math.pow(l, wl);
  
  return Math.pow(product, 1 / totalWeight);
};
```

---

## 5. UI Component Specification

### Weight Slider Component

Create a reusable slider:

```jsx
const WeightSlider = ({ label, tooltip, value, onChange }) => (
  <div className="flex items-center gap-3">
    <div className="w-24 text-sm font-medium text-gray-700" title={tooltip}>
      {label}
    </div>
    <input
      type="range"
      min="0"
      max="3"
      step="0.5"
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer"
    />
    <div className="w-8 text-sm text-gray-600 text-right">
      {value.toFixed(1)}
    </div>
  </div>
);
```

### Weight Panel Placement

Add a collapsible panel near the sort dropdown. Suggested structure:

```
[Sort Dropdown: ▼ Mega Score]  [⚙️ Tune Weights]

┌─ Weight Configuration (collapsible) ─────────────┐
│                                                   │
│  Discussion  ────●──────────────  1.0            │
│  Virality    ──────────●────────  2.0            │
│  Engagement  ────●──────────────  1.0            │
│  Evergreen   ●──────────────────  0.0            │
│                                                   │
│  [Reset to Defaults]                              │
└───────────────────────────────────────────────────┘
```

### Weight Range Recommendations

| Value | Meaning | Use Case |
|-------|---------|----------|
| 0 | Ignored completely | "I don't care about this at all" |
| 0.5 | Half weight | "Consider but de-emphasize" |
| 1.0 | Normal (default) | Balanced consideration |
| 2.0 | Double weight | "This matters more to me" |
| 3.0 | Triple weight | "This is my primary criterion" |

---

## 6. Reactivity and Dependencies

### useEffect Dependency Array

The existing effect that handles sorting needs `weights` added:

```javascript
useEffect(() => {
  if (minimalVideos.length > 0 && channelAverages) {
    const enrichedForSort = enrichForSorting(
      minimalVideos,
      channelAverages.avgCpd,
      channelAverages.avgViews,
      channelAverages.avgEngagement,
      channelAverages.avgSustainedQuality,  // ADD
      maxAge,
      weights  // ADD
    );
    // ... rest of sorting logic
  }
}, [sortBy, minimalVideos, channelAverages, currentPage, maxAge, weights]);  // ADD weights
```

### Performance Consideration

Changing weights triggers full re-enrichment and re-sort. For 500+ videos this is still fast (<50ms typically), but if you want smoother slider interaction, consider:

1. **Debounce**: Only recompute 150ms after slider stops moving
2. **Memoization**: Cache enriched videos, only recompute megaScore on weight change

Debounce is simpler and probably sufficient:

```javascript
const [pendingWeights, setPendingWeights] = useState(weights);

useEffect(() => {
  const timer = setTimeout(() => setWeights(pendingWeights), 150);
  return () => clearTimeout(timer);
}, [pendingWeights]);

// Sliders update pendingWeights, not weights directly
```

---

## 7. Display Integration

### Mega Score Badge

Add to the badge section of video cards:

```jsx
{video.megaScore > 2.5 && (
  <span className="px-2 py-1 bg-gradient-to-r from-yellow-100 to-orange-100 text-orange-800 rounded text-xs font-semibold">
    ⭐ Top Pick
  </span>
)}
```

Threshold of 2.5 means: on average, this video is 2.5x better than channel average across all weighted dimensions.

### Mega Score Display Value

Show the computed score on expanded video details:

```jsx
<div>
  <span className="text-gray-600">Mega Score =</span>{' '}
  <span className="font-bold">{video.megaScore.toFixed(2)}</span>
  <span className="text-gray-500 text-xs ml-2">
    (weighted combination of {Object.entries(weights)
      .filter(([_, w]) => w > 0)
      .map(([k]) => k)
      .join(', ')})
  </span>
</div>
```

---

## 8. Critical Implementation Pitfalls

### Pitfall 1: Zero and Negative Values

**Problem**: Geometric mean requires positive inputs. `Math.pow(0, 0.5)` = 0, which zeros out the entire product.

**Solution**: The EPSILON floor (0.001) in `computeMegaScore`. Never skip this.

**Test case**: A video with 0 comments on day 1 should still get a valid mega score.

### Pitfall 2: Weight Normalization Edge Case

**Problem**: If user sets all weights to 0, you get division by zero.

**Solution**: The `if (totalWeight === 0) return 1.0` guard clause. Alternatively, disable the "0" option on at least one slider.

### Pitfall 3: avgSustainedQuality Computation

**Problem**: `sustainedQuality` uses exponential decay based on `maxAge`, but `maxAge` is only known after processing all videos.

**Solution**: Compute in two passes (already happening in codebase):
1. First pass: compute basic metrics including `sustainedQuality`
2. Then compute `avgSustainedQuality` as mean
3. Store in `channelAverages`

**Location**: In `analyzeChannel()`, after the `processedVideos.map()` block, add:

```javascript
const avgSustainedQuality = processedVideos.reduce((sum, v) => {
  const sq = v.engagementRate * Math.exp(-v.daysAgo / channelMaxAge);
  return sum + sq;
}, 0) / processedVideos.length;
```

### Pitfall 4: Stale Weights in Export/Import

**Problem**: Exported JSON should include weight configuration so reloading preserves user's tuning.

**Solution**: Add `weights` to export data structure and restore on load:

```javascript
// In exportData()
const data = {
  ...existing,
  weights,  // ADD
};

// In loadData()
if (data.weights) {
  setWeights(data.weights);
}
```

### Pitfall 5: Score Interpretation Confusion

**Problem**: Users may not understand what "2.5" means as a mega score.

**Solution**: Add interpretive text:

| Score Range | Interpretation |
|-------------|----------------|
| < 0.5 | Well below channel average |
| 0.5 - 1.0 | Below average |
| 1.0 - 1.5 | Average |
| 1.5 - 2.5 | Above average |
| 2.5 - 5.0 | Excellent |
| > 5.0 | Exceptional outlier |

Display as tooltip or in the metrics explanation section.

---

## 9. Integration Checklist

For the builder, here's the implementation order:

### Phase 1: Data Layer
- [ ] Add `avgSustainedQuality` computation in `analyzeChannel()`
- [ ] Add to `channelAverages` state object
- [ ] Create `computeMegaScore()` pure function
- [ ] Modify `enrichForSorting()` to compute `sustainedQualityRatio` and `megaScore`
- [ ] Add `megaScore` to metrics object for sorting

### Phase 2: State Layer
- [ ] Add `weights` state with defaults
- [ ] Add `weights` to useEffect dependency array
- [ ] Pass `weights` through to `enrichForSorting()`
- [ ] Implement debounce if desired

### Phase 3: UI Layer
- [ ] Create `WeightSlider` component
- [ ] Add collapsible weight configuration panel
- [ ] Add "Mega Score" sort option to dropdown
- [ ] Add mega score badge to video cards
- [ ] Add mega score to expanded details view
- [ ] Add weight configuration to explanation section

### Phase 4: Persistence
- [ ] Include `weights` in `exportData()`
- [ ] Restore `weights` in `loadData()`
- [ ] Consider localStorage for weight persistence across sessions

---

## 10. Optional Enhancements

If scope permits:

1. **Presets**: "Discussion-focused", "Virality-focused", "Quality-focused" buttons that set weight configurations

2. **Score Distribution Visualization**: Small histogram showing where current video's mega score falls in channel distribution

3. **Correlation Warning**: If user cranks two correlated-ish weights (though we've minimized this), show subtle warning

4. **Per-Session Memory**: Save last-used weights to localStorage so returning users don't have to re-tune

---

That's the architectural spec. Hand this to your builder and they should have everything needed to implement without ambiguity. The critical sections are 4 (computation flow), 6 (reactivity), and 8 (pitfalls) - those are where things typically go wrong.
