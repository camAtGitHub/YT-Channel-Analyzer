// YT Channel Analyzer
// File: src/YouTubeAnalyzer.tsx

import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  TrendingUp,
  MessageSquare,
  Eye,
  ThumbsUp,
  Download,
  RefreshCw,
  Sparkles,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Info,
  Clock,
} from 'lucide-react';
import {
  DEFAULT_WEIGHTS,
  computeAnalytics,
  computeMegaScore,
  compareDesc,
  daysSince,
  parseCount,
  parseDuration,
  sanitizeWeights,
} from './stats';

const YouTubeAnalyzer = () => {
  const [apiKey, setApiKey] = useState('');
  const [channelInput, setChannelInput] = useState('');
  const [videos, setVideos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sortBy, setSortBy] = useState('cpd');
  const [channelInfo, setChannelInfo] = useState(null);
  const [hasApiKey, setHasApiKey] = useState(false);
  const [progress, setProgress] = useState('');
  const [expandedVideo, setExpandedVideo] = useState(null);
  const [channelAverages, setChannelAverages] = useState(null);
  const [minVideoLength, setMinVideoLength] = useState(2);
  const [maxVideosToAnalyze, setMaxVideosToAnalyze] = useState(500);
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);
  const [fetchedCount, setFetchedCount] = useState(0);
  const [filteredCount, setFilteredCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(0);
  const videosPerPage = 50;
  const [minimalVideos, setMinimalVideos] = useState([]);
  const [sortedMinimal, setSortedMinimal] = useState([]);
  const [maxAge, setMaxAge] = useState(0);
  const [outlierFilter, setOutlierFilter] = useState('none');
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);
  const [apiCallCount, setApiCallCount] = useState(0);
  const [weights, setWeights] = useState(DEFAULT_WEIGHTS);
  const [pendingWeights, setPendingWeights] = useState(DEFAULT_WEIGHTS);
  const [showWeightPanel, setShowWeightPanel] = useState(false);

  // Load API key from localStorage on mount
  useEffect(() => {
    try {
      const savedApiKey = localStorage.getItem('yt-analyzer-api-key');
      if (savedApiKey) {
        setApiKey(savedApiKey);
        setHasApiKey(true);
      }
    } catch (err) {
      console.error('Failed to load API key from localStorage:', err);
    }
  }, []);

  // Load weights from localStorage on mount
  useEffect(() => {
    try {
      const savedWeights = localStorage.getItem('yt-analyzer-weights');
      if (savedWeights) {
        const parsed = sanitizeWeights(JSON.parse(savedWeights));
        setWeights(parsed);
        setPendingWeights(parsed);
      }
    } catch (err) {
      console.error('Failed to load weights from localStorage:', err);
    }
  }, []);

  // Debounce weight changes
  useEffect(() => {
    const timer = setTimeout(() => {
      setWeights(pendingWeights);
      try {
        localStorage.setItem('yt-analyzer-weights', JSON.stringify(pendingWeights));
      } catch (err) {
        console.error('Failed to save weights to localStorage:', err);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [pendingWeights]);

  // Debug function for browser console
  useEffect(() => {
    window.debugYouTubeAnalyzer = () => {
      console.log('🔧 YouTube Analyzer Debug Info:');
      console.log('- videos.length:', videos.length);
      console.log('- sortedMinimal.length:', sortedMinimal.length);
      console.log('- minimalVideos.length:', minimalVideos.length);
      console.log('- outlierFilter:', outlierFilter);
      console.log('- channelAverages:', channelAverages);
      console.log('- currentPage:', currentPage);
      console.log('- maxAge:', maxAge);

      if (minimalVideos.length > 0 && channelAverages) {
        const sample = minimalVideos[0];
        console.log('- Sample video:', {
          title: sample.title?.substring(0, 50) + '...',
          views: sample.views,
          engagementRate: sample.engagementRate,
          zEngagement: sample.zEngagement,
          cpd: sample.cpd,
          cpdRatio: sample.cpdRatio,
        });
      }

      return 'Debug info logged above';
    };
  }, [videos, sortedMinimal, minimalVideos, outlierFilter, channelAverages, currentPage, maxAge]);

  const metrics = {
    cpd: (v) => v.cpd,
    cpv: (v) => v.cpv,
    lpv: (v) => v.lpv,
    engagement: (v) => v.engagementRate,
    views: (v) => v.views,
    greatQuality: (v) => v.greatQuality,
    hiddenGemV2: (v) => v.hiddenGemV2,
    sustainedQuality: (v) => v.sustainedQuality,
    qualityPercentile: (v) => v.qualityPercentile,
    powerCpd: (v) => v.powerCpd,
    zEngagement: (v) => v.zEngagement,
    megaScore: (v) => v.megaScore,
    viralOutliers: (v) => v.viewsRatio,
    engagementOutliers: (v) => v.zEngagement,
    commentOutliers: (v) => v.cpdRatio,
    underperformers: (v) => -v.zEngagement,
  };



  // Every score is computed once, when data is fetched or loaded (see
  // computeAnalytics in stats.ts). Here we only add the Mega Score (it
  // depends on the weights), then filter, sort and paginate.
  useEffect(() => {
    if (minimalVideos.length > 0 && channelAverages) {
      const scoredForSort = minimalVideos.map((video) => ({
        ...video,
        megaScore: computeMegaScore(video, weights),
      }));
      let filteredVideos = scoredForSort;

      // Apply filtering for outlier sorts
      if (sortBy === 'viralOutliers') {
        filteredVideos = scoredForSort.filter((video) => video.viewsRatio > 5);
      } else if (sortBy === 'engagementOutliers') {
        filteredVideos = scoredForSort.filter((video) => video.zEngagement > 3);
      } else if (sortBy === 'commentOutliers') {
        filteredVideos = scoredForSort.filter((video) => video.cpdRatio > 10);
      } else if (sortBy === 'underperformers') {
        filteredVideos = scoredForSort.filter((video) => video.zEngagement < -2);
      }

      const newSorted = [...filteredVideos].sort((a, b) =>
        compareDesc(metrics[sortBy](a), metrics[sortBy](b)),
      );

      setSortedMinimal(newSorted);

      // Reset to first page if current page is beyond available videos
      const maxPage = Math.max(0, Math.ceil(newSorted.length / videosPerPage) - 1);
      const actualCurrentPage = currentPage > maxPage ? 0 : currentPage;
      if (actualCurrentPage !== currentPage) {
        setCurrentPage(actualCurrentPage);
      }

      const start = actualCurrentPage * videosPerPage;
      setVideos(newSorted.slice(start, start + videosPerPage));
    }
  }, [sortBy, minimalVideos, channelAverages, currentPage, weights]);

  // Display helpers: unknown values (hidden likes, comments off, too new to
  // score) show as a dash instead of NaN.
  const fmt = (x, digits) => (Number.isFinite(x) ? x.toFixed(digits) : '—');
  const fmtCount = (x, unknown = 'hidden') =>
    Number.isFinite(x) ? x.toLocaleString() : unknown;

  const formatDuration = (seconds) => {
    if (seconds === 0) return '0:00';
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${minutes}:${secs.toString().padStart(2, '0')}`;
  };

  const extractChannelId = (input) => {
    const cleanInput = input.trim();

    if (cleanInput.startsWith('UC') && cleanInput.length === 24) {
      return cleanInput;
    }

    const urlPatterns = [
      /youtube\.com\/channel\/(UC[\w-]{22})/,
      /youtube\.com\/@([\w-]+)/,
      /youtube\.com\/c\/([\w-]+)/,
      /youtube\.com\/user\/([\w-]+)/,
    ];

    for (const pattern of urlPatterns) {
      const match = cleanInput.match(pattern);
      if (match) return match[1];
    }

    return cleanInput;
  };

  const fetchChannelId = async (handle) => {
    if (handle.startsWith('UC')) return handle;

    try {
      setApiCallCount((prev) => prev + 1);
      const response = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?part=id&forHandle=${handle}&key=${apiKey}`,
      );

      const data = await response.json();

      if (data.items && data.items.length > 0) {
        return data.items[0].id;
      }

      setApiCallCount((prev) => prev + 1);
      const searchResponse = await fetch(
        `https://www.googleapis.com/youtube/v3/search?part=snippet&type=channel&q=${handle}&key=${apiKey}&maxResults=1`,
      );

      const searchData = await searchResponse.json();

      if (searchData.items && searchData.items.length > 0) {
        return searchData.items[0].snippet.channelId;
      }
    } catch (err) {
      console.error('Error fetching channel ID:', err);
    }

    return null;
  };

  const analyzeChannel = async () => {
    if (!apiKey) {
      setError('Please enter your YouTube API key');
      return;
    }

    if (!channelInput) {
      setError('Please enter a channel URL or ID');
      return;
    }

    setLoading(true);
    setError('');
    setVideos([]);
    setProgress('Starting analysis...');
    setApiCallCount(0);

    try {
      const extractedId = extractChannelId(channelInput);
      setProgress('Resolving channel ID...');
      const channelId = await fetchChannelId(extractedId);

      if (!channelId) {
        throw new Error('Could not find channel. Please check the URL or ID.');
      }

      setProgress('Fetching channel information...');

      setApiCallCount((prev) => prev + 1);
      const channelResponse = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?part=contentDetails,snippet,statistics&id=${channelId}&key=${apiKey}`,
      );

      const channelData = await channelResponse.json();

      if (channelData.error) {
        throw new Error(channelData.error.message);
      }

      if (!channelData.items || channelData.items.length === 0) {
        throw new Error('Channel not found');
      }

      const channel = channelData.items[0];
      setChannelInfo({
        title: channel.snippet.title,
        subscribers: parseInt(channel.statistics.subscriberCount || 0),
        totalVideos: parseInt(channel.statistics.videoCount || 0),
      });

      const uploadsPlaylistId = channel.contentDetails.relatedPlaylists.uploads;

      if (maxVideosToAnalyze > 2000) {
        const confirmed = window.confirm(
          `Fetching ${maxVideosToAnalyze} videos may take some time. Continue?`,
        );
        if (!confirmed) {
          setLoading(false);
          return;
        }
      }

      setProgress('Fetching video list...');
      let allVideoIds = [];
      let nextPageToken = null;
      let pageCount = 0;
      const maxPages = Math.min(Math.ceil(maxVideosToAnalyze / 50), 2000);

      while (pageCount < maxPages && allVideoIds.length < maxVideosToAnalyze) {
        const playlistUrl = `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId=${uploadsPlaylistId}&maxResults=50&key=${apiKey}${nextPageToken ? `&pageToken=${nextPageToken}` : ''}`;

        setApiCallCount((prev) => prev + 1);
        const playlistResponse = await fetch(playlistUrl);
        const playlistData = await playlistResponse.json();

        if (playlistData.error) {
          throw new Error(playlistData.error.message);
        }

        const videoIds = playlistData.items.map(
          (item) => item.contentDetails.videoId,
        );
        allVideoIds = [...allVideoIds, ...videoIds];

        nextPageToken = playlistData.nextPageToken;
        pageCount++;

        if (!nextPageToken) break;
      }

      allVideoIds = allVideoIds.slice(0, maxVideosToAnalyze);
      setFetchedCount(allVideoIds.length);
      setProgress(`Fetching details for ${allVideoIds.length} videos...`);

      const videoDetails = [];
      for (let i = 0; i < allVideoIds.length; i += 50) {
        const batch = allVideoIds.slice(i, i + 50);
        setProgress(
          `Fetching video details (${i + batch.length}/${allVideoIds.length})...`,
        );

        const videoUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${batch.join(',')}&key=${apiKey}`;

        setApiCallCount((prev) => prev + 1);
        const videoResponse = await fetch(videoUrl);
        const videoData = await videoResponse.json();

        if (videoData.error) {
          throw new Error(videoData.error.message);
        }

        videoDetails.push(...videoData.items);
      }

      // Filter videos based on minimum length and max count
      const minLengthSeconds = minVideoLength * 60;
      let filteredVideoDetails = videoDetails.filter((video) => {
        const duration = parseDuration(video.contentDetails?.duration || '');
        return duration >= minLengthSeconds;
      });

      // Limit to max videos to analyze
      filteredVideoDetails = filteredVideoDetails.slice(0, maxVideosToAnalyze);

      setFilteredCount(videoDetails.length - filteredVideoDetails.length);
      setProgress(`Filtering videos (min ${minVideoLength}min length)...`);

      if (filteredVideoDetails.length === 0) {
        throw new Error(
          `No videos of ${minVideoLength}+ minutes found. Lower the minimum length and try again.`,
        );
      }

      setProgress('Calculating analytics...');
      const now = new Date();
      const rawVideos = filteredVideoDetails.map((video) => {
        const publishedAt = new Date(video.snippet.publishedAt);
        const duration = parseDuration(video.contentDetails?.duration || '');

        return {
          id: video.id,
          title: video.snippet.title,
          publishedAt,
          // Fractional days, so a 2-hour-old and a 47-hour-old upload differ
          daysAgo: daysSince(publishedAt, now),
          views: parseCount(video.statistics.viewCount) || 0,
          // NaN when the creator hides likes or turns comments off: unknown,
          // not zero, so these videos are left out of those baselines
          likes: parseCount(video.statistics.likeCount),
          comments: parseCount(video.statistics.commentCount),
          duration,
          formattedDuration: formatDuration(duration),
        };
      });

      const { videos: scored, baselines, maxAge: channelMaxAge } =
        computeAnalytics(rawVideos);

      setMaxAge(channelMaxAge);
      setMinimalVideos(scored);
      setChannelAverages(baselines);

      setProgress('');
    } catch (err) {
      setError(err.message || 'An error occurred while fetching data');
    } finally {
      setLoading(false);
    }
  };

  const exportData = () => {
    const data = {
      minimalVideos,
      channelInfo,
      channelAverages,
      fetchedCount,
      filteredCount,
      sortBy,
      maxAge,
      weights,
      timestamp: Date.now(),
    };
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const filename = `youtube-analysis-${channelInfo?.title || 'unknown'}-${dateStr}.json`;
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportToCSV = () => {
    const headers = [
      'Title',
      'Views',
      'Likes',
      'Comments',
      'Duration',
      'CPD',
      'CPV',
      'LPV',
      'Engagement Rate',
      'Days Ago',
      'Published',
      'URL',
    ];
    const rows = sortedMinimal.map((v) => [
      `"${v.title.replace(/"/g, '""')}"`,
      v.views,
      Number.isFinite(v.likes) ? v.likes : '',
      Number.isFinite(v.comments) ? v.comments : '',
      v.formattedDuration,
      Number.isFinite(v.cpd) ? v.cpd.toFixed(4) : '',
      Number.isFinite(v.cpv) ? v.cpv.toFixed(6) : '',
      Number.isFinite(v.lpv) ? v.lpv.toFixed(6) : '',
      Number.isFinite(v.engagementRate) ? v.engagementRate.toFixed(6) : '',
      Math.floor(v.daysAgo),
      new Date(v.publishedAt).toISOString().split('T')[0],
      `https://www.youtube.com/watch?v=${v.id}`,
    ]);

    const csv = [headers, ...rows].map((row) => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `youtube-analysis-${Date.now()}.csv`;
    a.click();
  };

  const reset = () => {
    setChannelInput('');
    setVideos([]);
    setError('');
    setChannelInfo(null);
    setProgress('');
    setExpandedVideo(null);
    setChannelAverages(null);
  };

  const loadData = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (data.minimalVideos && data.channelInfo && data.channelAverages) {
          // JSON turns NaN into null; restore "unknown" before rescoring
          const toNum = (x) => (x === null || x === undefined ? NaN : Number(x));
          const rawVideos = data.minimalVideos.map((v) => ({
            id: v.id,
            title: v.title,
            publishedAt: v.publishedAt,
            daysAgo: Math.max(toNum(v.daysAgo), 1 / 24),
            views: toNum(v.views) || 0,
            likes: toNum(v.likes),
            comments: toNum(v.comments),
            duration: toNum(v.duration) || 0,
            formattedDuration: v.formattedDuration,
          }));
          const { videos: scored, baselines, maxAge: loadedMaxAge } =
            computeAnalytics(rawVideos);

          setMinimalVideos(scored);
          setChannelInfo(data.channelInfo);
          setChannelAverages(baselines);
          setFetchedCount(data.fetchedCount || 0);
          setFilteredCount(data.filteredCount || 0);
          setSortBy(metrics[data.sortBy] ? data.sortBy : 'cpd');
          setMaxAge(loadedMaxAge);
          if (data.weights) {
            const loadedWeights = sanitizeWeights(data.weights);
            setWeights(loadedWeights);
            setPendingWeights(loadedWeights);
          }
          setHasApiKey(true);
          setError('');
          setCurrentPage(0);
        } else {
          setError('Invalid data file. Please check the file format.');
        }
      } catch (err) {
        setError('Failed to load data. The file may be corrupted.');
      }
    };
    reader.readAsText(file);
  };

  const clearApiKey = () => {
    try {
      localStorage.removeItem('yt-analyzer-api-key');
    } catch (err) {
      console.error('Failed to clear API key from localStorage:', err);
    }
    setApiKey('');
    setHasApiKey(false);
    setShowApiKeyModal(false);
    reset();
  };

  const getMaskedApiKey = () => {
    if (apiKey.length <= 4) return apiKey;
    const first2 = apiKey.substring(0, 2);
    const last2 = apiKey.substring(apiKey.length - 2);
    const maskedLength = Math.max(0, apiKey.length - 4);
    const masked = '*'.repeat(Math.min(maskedLength, 20));
    return `${first2}${masked}${last2}`;
  };

  const toggleVideoDetails = (videoId) => {
    setExpandedVideo(expandedVideo === videoId ? null : videoId);
  };

  if (!hasApiKey) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-red-50 to-pink-50 p-8">
        <div className="max-w-2xl mx-auto">
          <div className="bg-white rounded-2xl shadow-xl p-8">
            <div className="flex items-center gap-3 mb-6">
              <BarChart3 className="w-8 h-8 text-red-600" />
              <h1 className="text-3xl font-bold text-gray-900">
                YouTube Channel Analyzer
              </h1>
            </div>

            <div className="mb-6">
              <p className="text-gray-600 mb-4">
                Discover the best videos on any YouTube channel using advanced
                engagement metrics and analytics.
              </p>

              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
                <h3 className="font-semibold text-blue-900 mb-2">
                  Getting your YouTube API Key:
                </h3>
                <ol className="text-sm text-blue-800 space-y-1 list-decimal list-inside">
                  <li>
                    Go to{' '}
                    <a
                      href="https://console.cloud.google.com/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      Google Cloud Console
                    </a>
                  </li>
                  <li>Create a new project or select an existing one</li>
                  <li>Enable the "YouTube Data API v3"</li>
                  <li>Go to "Credentials" and create an API key</li>
                  <li>Copy and paste it below</li>
                </ol>
              </div>
            </div>

            <label className="block text-sm font-medium text-gray-700 mb-2">
              YouTube Data API Key
            </label>

            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Enter your API key..."
              autoComplete="current-password"
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent mb-4"
            />

            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Or Load Saved Data
              </label>

              <input
                type="file"
                accept=".json"
                onChange={loadData}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent"
              />
            </div>

            <button
              onClick={() => {
                if (apiKey) {
                  try {
                    localStorage.setItem('yt-analyzer-api-key', apiKey);
                  } catch (err) {
                    console.error('Failed to save API key to localStorage:', err);
                  }
                  setHasApiKey(true);
                } else {
                  setError('Please enter an API key');
                }
              }}
              className="w-full bg-red-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-red-700 transition"
            >
              Continue
            </button>

            {error && (
              <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                {error}
              </div>
            )}

            <div className="mt-6 text-xs text-gray-500">
              <p className="font-semibold mb-1">Privacy Note:</p>
              <p>
                Your API key is stored in your browser's local storage and persists across sessions.
                It is never sent to any server except Google's YouTube API. The key remains on your
                device and can be cleared at any time using the "Change API Key" button.
               </p>
             </div>
           </div>
         </div>
       </div>
     );
   }

  return (
    <div className="min-h-screen bg-gradient-to-br from-red-50 to-pink-50 p-4 md:p-8">
      <div className="max-w-7xl mx-auto">
        <div className="bg-white rounded-2xl shadow-xl p-6 md:p-8 mb-6">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <BarChart3 className="w-8 h-8 text-red-600" />
              <h1 className="text-2xl md:text-3xl font-bold text-gray-900">
                YouTube Channel Analyzer
              </h1>
            </div>

            <button
              onClick={() => setShowApiKeyModal(true)}
              className="text-sm text-gray-600 hover:text-gray-900"
            >
              Change API Key
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Channel URL or ID
              </label>

              <input
                type="text"
                value={channelInput}
                onChange={(e) => setChannelInput(e.target.value)}
                placeholder="e.g., https://youtube.com/@channelname or UC..."
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent"
                disabled={loading}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Or Load Saved Analysis
              </label>

              <input
                type="file"
                accept=".json"
                onChange={loadData}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent"
              />
            </div>

            <div className="mb-4">
              <button
                onClick={() => setShowAdvancedOptions(!showAdvancedOptions)}
                className="flex items-center gap-2 text-sm text-blue-600 hover:text-blue-800 font-medium"
              >
                {showAdvancedOptions ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
                Advanced Options
              </button>

              {showAdvancedOptions && (
                <div className="mt-3 p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Minimum Video Length (0 = no restriction)
                    </label>

                    <select
                      value={minVideoLength}
                      onChange={(e) =>
                        setMinVideoLength(parseInt(e.target.value))
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent"
                    >
                      <option value={0}>0 minutes (no restriction)</option>
                      <option value={2}>2 minutes</option>
                      <option value={5}>5 minutes</option>
                      <option value={7}>7 minutes</option>
                      <option value={9}>9 minutes</option>
                      <option value={14}>14 minutes</option>
                      <option value={19}>19 minutes</option>
                      <option value={30}>30 minutes</option>
                      <option value={60}>60 minutes</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Max Videos to Analyze (1-100,000)
                    </label>

                    <input
                      type="number"
                      value={maxVideosToAnalyze}
                      onChange={(e) => {
                        const value = parseInt(e.target.value);
                        if (value >= 1 && value <= 100000) {
                          setMaxVideosToAnalyze(value);
                        }
                      }}
                      min={1}
                      max={100000}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500 focus:border-transparent"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex gap-3">
              <button
                onClick={analyzeChannel}
                disabled={loading || !channelInput}
                className="flex-1 bg-red-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-red-700 transition disabled:bg-gray-300 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-5 h-5 animate-spin" />
                    Analyzing...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-5 h-5" />
                    Analyze Channel
                  </>
                )}
              </button>

              {videos.length > 0 && (
                <button
                  onClick={reset}
                  className="px-6 py-3 border border-gray-300 rounded-lg font-semibold hover:bg-gray-50 transition"
                >
                  Reset
                </button>
              )}
            </div>

            {progress && (
              <div className="flex items-center gap-2 text-sm text-gray-600">
                <RefreshCw className="w-4 h-4 animate-spin" />
                {progress}
                {progress.includes('Fetching video list') && apiCallCount > 0 && (
                  <span className="ml-2 font-semibold text-blue-600">
                    (API calls: {apiCallCount})
                  </span>
                )}
              </div>
            )}
          </div>

          {error && (
            <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-lg">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                <div className="text-red-700">{error}</div>
              </div>
            </div>
          )}
        </div>

        {channelInfo && channelAverages && (
          <div className="bg-white rounded-2xl shadow-xl p-6 mb-6">
            <h2 className="text-xl font-bold text-gray-900 mb-4">
              {channelInfo.title}
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              <div className="text-center">
                <div className="text-2xl font-bold text-red-600">
                  {channelInfo.subscribers.toLocaleString()}
                </div>
                <div className="text-sm text-gray-600">Subscribers</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-red-600">
                  {channelInfo.totalVideos.toLocaleString()}
                </div>
                <div className="text-sm text-gray-600">Total Videos</div>
              </div>
              <div className="text-center">
                <div className="text-2xl font-bold text-red-600">
                  {sortedMinimal.length.toLocaleString()}
                </div>
                <div className="text-sm text-gray-600">Analyzed</div>
              </div>
              <div className="text-center">
                <div className="text-lg font-bold text-gray-700">
                  {fetchedCount.toLocaleString()}
                </div>
                <div className="text-sm text-gray-600">Fetched</div>
              </div>
            </div>

            {filteredCount > 0 && minVideoLength > 0 && (
              <div className="text-center text-sm text-gray-600 mb-4">
                {filteredCount.toLocaleString()} video
                {filteredCount !== 1 ? 's' : ''} excluded (shorter than{' '}
                {minVideoLength} min)
              </div>
            )}

            <div className="border-t pt-4">
              <h3 className="font-semibold text-gray-900 mb-3">
                Channel Baselines (medians, used for comparisons)
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
                <div>
                  <div className="text-gray-600">Median Comments/Day</div>
                  <div className="font-semibold text-gray-900">
                    {fmt(channelAverages.medCpd, 2)}
                  </div>
                </div>
                <div>
                  <div className="text-gray-600">Median Views</div>
                  <div className="font-semibold text-gray-900">
                    {Number.isFinite(channelAverages.medViews)
                      ? channelAverages.medViews.toLocaleString(undefined, {
                          maximumFractionDigits: 0,
                        })
                      : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-gray-600">Median Engagement Rate</div>
                  <div className="font-semibold text-gray-900">
                    {fmt(channelAverages.medEngagement * 100, 3)}%
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {minimalVideos.length > 0 && (
          <>
            <div className="bg-white rounded-2xl shadow-xl p-6 mb-6">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-4">
                <h2 className="text-xl font-bold text-gray-900">Results</h2>

                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={() => setShowWeightPanel(!showWeightPanel)}
                    className="flex items-center gap-2 px-4 py-2 bg-gray-100 text-gray-700 rounded-lg font-semibold hover:bg-gray-200 transition"
                    title="Tune Mega Score weights"
                  >
                    <span>⚙️</span>
                    Tune Weights
                  </button>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-red-500"
                  >
                    <option value="cpd">Comments Per Day</option>
                    <option value="cpv">Comments Per View</option>
                    <option value="lpv">Likes Per View</option>
                    <option value="engagement">Engagement Rate</option>
                    <option value="views">Views</option>
                    <option value="greatQuality">Great Quality Score</option>
                    <option value="hiddenGemV2">Hidden Gem V2</option>
                    <option value="sustainedQuality">Sustained Quality</option>
                    <option value="qualityPercentile">
                      Quality Percentile
                    </option>
                    <option value="powerCpd">Power CPD</option>
                    <option value="zEngagement">Z-Score Engagement</option>
                    <option value="megaScore">
                      ⭐ Mega Score (Combined)
                    </option>
                    <option value="viralOutliers">
                      🔥 Viral Outliers (5x+ views for age)
                    </option>
                    <option value="engagementOutliers">
                      ⚡ Engagement Outliers (z &gt; 3)
                    </option>
                    <option value="commentOutliers">
                      💬 Comment Outliers (10x+ CPD for age)
                    </option>
                    <option value="underperformers">
                      📉 Underperformers (z &lt; -2)
                    </option>
                  </select>

                  <button
                    onClick={exportData}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold hover:bg-blue-700 transition"
                  >
                    <Download className="w-5 h-5" />
                    Save Data for Offline Viewing
                  </button>

                  <button
                    onClick={exportToCSV}
                    className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg font-semibold hover:bg-green-700 transition"
                  >
                    <Download className="w-5 h-5" />
                    Export CSV
                  </button>
                </div>
              </div>

              {showWeightPanel && (
                <div className="mb-4 p-4 bg-gray-50 rounded-lg border border-gray-200">
                  <h3 className="font-semibold text-gray-900 mb-3">
                    Weight Configuration
                  </h3>
                  <p className="text-sm text-gray-600 mb-4">
                    Adjust weights to customize how the Mega Score combines the four dimensions. Higher weight = more importance. 0 = ignore completely.
                  </p>
                  
                  <div className="space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="w-24 text-sm font-medium text-gray-700" title="How much conversation this video generates">
                        Discussion
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="3"
                        step="0.5"
                        value={pendingWeights.discussion}
                        onChange={(e) => setPendingWeights({ ...pendingWeights, discussion: parseFloat(e.target.value) })}
                        className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer"
                      />
                      <div className="w-8 text-sm text-gray-600 text-right">
                        {pendingWeights.discussion.toFixed(1)}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="w-24 text-sm font-medium text-gray-700" title="How widely this video spread compared to typical">
                        Virality
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="3"
                        step="0.5"
                        value={pendingWeights.reach}
                        onChange={(e) => setPendingWeights({ ...pendingWeights, reach: parseFloat(e.target.value) })}
                        className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer"
                      />
                      <div className="w-8 text-sm text-gray-600 text-right">
                        {pendingWeights.reach.toFixed(1)}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="w-24 text-sm font-medium text-gray-700" title="How actively viewers interact with this video">
                        Engagement
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="3"
                        step="0.5"
                        value={pendingWeights.quality}
                        onChange={(e) => setPendingWeights({ ...pendingWeights, quality: parseFloat(e.target.value) })}
                        className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer"
                      />
                      <div className="w-8 text-sm text-gray-600 text-right">
                        {pendingWeights.quality.toFixed(1)}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="w-24 text-sm font-medium text-gray-700" title="Views and engagement vs age peers, for videos 6+ months old (younger videos skip this)">
                        Evergreen
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="3"
                        step="0.5"
                        value={pendingWeights.longevity}
                        onChange={(e) => setPendingWeights({ ...pendingWeights, longevity: parseFloat(e.target.value) })}
                        className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer"
                      />
                      <div className="w-8 text-sm text-gray-600 text-right">
                        {pendingWeights.longevity.toFixed(1)}
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setPendingWeights(DEFAULT_WEIGHTS);
                    }}
                    className="mt-4 px-4 py-2 bg-gray-200 text-gray-700 rounded-lg font-semibold hover:bg-gray-300 transition text-sm"
                  >
                    Reset to Defaults
                  </button>

                  <div className="mt-4 p-3 bg-blue-50 rounded border border-blue-200">
                    <p className="text-xs text-blue-900">
                      <strong>Score Interpretation:</strong><br/>
                      1.0 = typical for this channel | &lt; 0.5 = Well below | 0.5-0.8 = Below | 0.8-1.25 = Typical | 1.25-2.5 = Above | 2.5-5.0 = Excellent | &gt; 5.0 = Exceptional
                    </p>
                  </div>
                </div>
              )}

               <div className="overflow-x-auto">
                {(() => {
                  // Show empty state if no videos AND we're using an outlier filter
                  const isOutlierSort = ['viralOutliers', 'engagementOutliers', 'commentOutliers', 'underperformers'].includes(sortBy);
                  if (videos.length === 0 && isOutlierSort) {
                    const filterName = sortBy === 'viralOutliers' ? 'Viral Outliers' : 
                      sortBy === 'engagementOutliers' ? 'Engagement Outliers' :
                      sortBy === 'commentOutliers' ? 'Comment Outliers' :
                      sortBy === 'underperformers' ? 'Underperformers' : sortBy;
                    return (
                      <div className="text-center py-12 bg-yellow-50 border-4 border-yellow-400 rounded-lg m-4">
                        <div className="text-6xl mb-4">⚠️</div>
                        <p className="text-yellow-800 text-xl font-bold mb-2">
                          No Matching Videos Found
                        </p>
                        <p className="text-yellow-700 text-lg">
                          No videos match the "{filterName}" filter criteria.
                        </p>
                        <p className="text-yellow-600 text-sm mt-2">
                          This channel doesn't have videos that meet this criteria.
                        </p>
                        <p className="text-yellow-600 text-sm mt-1">
                          Try selecting a different sort/filter option.
                        </p>
                      </div>
                    );
                  }
                  // Show regular empty state if no videos at all
                  if (videos.length === 0) {
                    return (
                      <div className="text-center py-12">
                        <p className="text-gray-500 text-lg">No videos to display.</p>
                      </div>
                    );
                  }
                  return (
                    <div className="space-y-3">
                      {videos.map((video, idx) => (
                    <div
                      key={video.id}
                      className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition"
                    >
                      <div className="flex items-start gap-4">
                        <div className="flex-shrink-0 w-8 h-8 bg-red-600 text-white rounded-full flex items-center justify-center font-bold">
                          {currentPage * videosPerPage + idx + 1}
                        </div>

                        <div className="flex-1 min-w-0">
                          <a
                            href={`https://www.youtube.com/watch?v=${video.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-lg font-semibold text-gray-900 hover:text-red-600 block mb-2"
                          >
                            {video.title}
                          </a>

                          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-sm mb-3">
                            <div className="flex items-center gap-2">
                              <Eye className="w-4 h-4 text-gray-400" />
                              <span className="font-semibold">
                                {video.views.toLocaleString()}
                              </span>
                              <span className="text-gray-600">views</span>
                            </div>

                            <div className="flex items-center gap-2">
                              <ThumbsUp className="w-4 h-4 text-gray-400" />
                              <span className="font-semibold">
                                {fmtCount(video.likes)}
                              </span>
                              <span className="text-gray-600">likes</span>
                            </div>

                            <div className="flex items-center gap-2">
                              <MessageSquare className="w-4 h-4 text-gray-400" />
                              <span className="font-semibold">
                                {fmtCount(video.comments, 'off')}
                              </span>
                              <span className="text-gray-600">comments</span>
                            </div>

                            <div className="flex items-center gap-2">
                              <TrendingUp className="w-4 h-4 text-gray-400" />
                              <span className="font-semibold">
                                {Math.floor(video.daysAgo)}
                              </span>
                              <span className="text-gray-600">days ago</span>
                            </div>

                            <div className="flex items-center gap-2">
                              <Clock className="w-4 h-4 text-gray-400" />
                              <span className="font-semibold">
                                {video.formattedDuration}
                              </span>
                              <span className="text-gray-600">duration</span>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2 mb-3">
                            <span className="px-2 py-1 bg-blue-100 text-blue-800 rounded text-xs font-semibold">
                              CPD: {fmt(video.cpd, 2)}
                            </span>

                            <span className="px-2 py-1 bg-purple-100 text-purple-800 rounded text-xs font-semibold">
                              CPV: {fmt(video.cpv * 1000, 2)}‰
                            </span>

                            <span className="px-2 py-1 bg-green-100 text-green-800 rounded text-xs font-semibold">
                              LPV: {fmt(video.lpv * 100, 2)}%
                            </span>

                            <span className="px-2 py-1 bg-orange-100 text-orange-800 rounded text-xs font-semibold">
                              Eng: {fmt(video.engagementRate * 100, 2)}%
                            </span>

                            {video.greatQuality > 2 && (
                              <span className="px-2 py-1 bg-red-100 text-red-800 rounded text-xs font-semibold">
                                🎬 Great Quality
                              </span>
                            )}

                            {video.hiddenGemV2 > 2 && (
                              <span className="px-2 py-1 bg-yellow-100 text-yellow-800 rounded text-xs font-semibold">
                                💎 Hidden Gem V2
                              </span>
                            )}

                            {video.sustainedQuality > 2 && (
                              <span className="px-2 py-1 bg-cyan-100 text-cyan-800 rounded text-xs font-semibold">
                                ⏰ Sustained Quality
                              </span>
                            )}

                            {video.qualityPercentile >= 90 && (
                              <span className="px-2 py-1 bg-emerald-100 text-emerald-800 rounded text-xs font-semibold">
                                🏆 Top 10% Quality
                              </span>
                            )}

                            {video.powerCpd > 2 * channelAverages.medPowerCpd && (
                              <span className="px-2 py-1 bg-teal-100 text-teal-800 rounded text-xs font-semibold">
                                ⚡ Power CPD
                              </span>
                            )}

                            {video.zEngagement > 2 && (
                              <span className="px-2 py-1 bg-purple-100 text-purple-800 rounded text-xs font-semibold">
                                ⚖️ Z-Score High
                              </span>
                            )}

                            {video.viewsRatio > 5 && (
                              <span className="px-2 py-1 bg-rose-100 text-rose-800 rounded text-xs font-semibold">
                                🔥 Viral Outlier
                              </span>
                            )}

                            {video.zEngagement > 3 && (
                              <span className="px-2 py-1 bg-indigo-100 text-indigo-800 rounded text-xs font-semibold">
                                ⚡ Engagement Outlier
                              </span>
                            )}

                            {video.cpdRatio > 10 && (
                              <span className="px-2 py-1 bg-sky-100 text-sky-800 rounded text-xs font-semibold">
                                💬 Comment Outlier
                              </span>
                            )}

                            {video.zEngagement < -2 && (
                              <span className="px-2 py-1 bg-amber-100 text-amber-800 rounded text-xs font-semibold">
                                📉 Underperformer
                              </span>
                            )}

                            {video.megaScore > 2.5 && (
                              <span className="px-2 py-1 bg-gradient-to-r from-yellow-100 to-orange-100 text-orange-800 rounded text-xs font-semibold">
                                ⭐ Top Pick
                              </span>
                            )}
                          </div>

                          <button
                            onClick={() => toggleVideoDetails(video.id)}
                            className="flex items-center gap-2 text-sm text-blue-600 hover:text-blue-800 font-medium"
                          >
                            {expandedVideo === video.id ? (
                              <>
                                <ChevronUp className="w-4 h-4" />
                                Hide Calculations
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-4 h-4" />
                                Show Calculations
                              </>
                            )}
                          </button>

                          {expandedVideo === video.id && (
                            <div className="mt-4 p-4 bg-gray-50 rounded-lg border border-gray-200 text-sm space-y-3">
                              <div>
                                <h4 className="font-semibold text-gray-900 mb-2">
                                  Basic Metrics
                                </h4>
                                <div className="space-y-1 font-mono text-xs">
                                  <div>
                                    <span className="text-gray-600">
                                      Comments Per Day (CPD) =
                                    </span>{' '}
                                    {fmtCount(video.comments, 'off')} comments ÷{' '}
                                    {fmt(video.daysAgo, 1)} days ={' '}
                                    <span className="font-bold">
                                      {fmt(video.cpd, 4)}
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-gray-600">
                                      Comments Per View (CPV) =
                                    </span>{' '}
                                    {fmtCount(video.comments, 'off')} comments ÷{' '}
                                    {video.views.toLocaleString()} views ={' '}
                                    <span className="font-bold">
                                      {fmt(video.cpv, 6)}
                                    </span>{' '}
                                    ({fmt(video.cpv * 1000, 2)}‰)
                                  </div>
                                  <div>
                                    <span className="text-gray-600">
                                      Likes Per View (LPV) =
                                    </span>{' '}
                                    {fmtCount(video.likes)} likes ÷{' '}
                                    {video.views.toLocaleString()} views ={' '}
                                    <span className="font-bold">
                                      {fmt(video.lpv, 6)}
                                    </span>{' '}
                                    ({fmt(video.lpv * 100, 2)}%)
                                  </div>
                                  <div>
                                    <span className="text-gray-600">
                                      Engagement Rate =
                                    </span>{' '}
                                    ({fmtCount(video.likes)} likes +{' '}
                                    {fmtCount(video.comments, 'off')} comments) ÷{' '}
                                    {video.views.toLocaleString()} views ={' '}
                                    <span className="font-bold">
                                      {fmt(video.engagementRate, 6)}
                                    </span>{' '}
                                    ({fmt(video.engagementRate * 100, 2)}%)
                                  </div>
                                  <div>
                                    <span className="text-gray-600">
                                      Adjusted Engagement =
                                    </span>{' '}
                                    (interactions +{' '}
                                    {fmt(channelAverages.priorViews, 0)} ×{' '}
                                    {fmt(channelAverages.pooledEngagement, 4)}) ÷
                                    (views + {fmt(channelAverages.priorViews, 0)})
                                    ={' '}
                                    <span className="font-bold">
                                      {fmt(video.engShrunk, 6)}
                                    </span>{' '}
                                    ({fmt(video.engShrunk * 100, 2)}%)
                                  </div>
                                </div>
                                <div className="text-gray-600 mt-1 text-xs">
                                  Adjusted engagement pulls low-view videos
                                  toward the channel rate, so a handful of
                                  views can't fake a high score. Rankings,
                                  z-scores and percentiles use it.
                                </div>
                              </div>

                              <div>
                                <h4 className="font-semibold text-gray-900 mb-2">
                                  Advanced Metrics
                                </h4>
                                <div className="space-y-1 font-mono text-xs">
                                  <div>
                                    <span className="text-gray-600">
                                      CPD Ratio =
                                    </span>{' '}
                                    CPD vs median of videos of similar age ={' '}
                                    <span className="font-bold">
                                      {fmt(video.cpdRatio, 2)}x
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-gray-600">
                                      Views Ratio =
                                    </span>{' '}
                                    views vs median of videos of similar age ={' '}
                                    <span className="font-bold">
                                      {fmt(video.viewsRatio, 2)}x
                                    </span>
                                  </div>
                                  <div>
                                    <span className="text-gray-600">
                                      Engagement Ratio =
                                    </span>{' '}
                                    {fmt(video.engShrunk, 6)} ÷{' '}
                                    {fmt(channelAverages.medEngagement, 6)}{' '}
                                    (channel median) ={' '}
                                    <span className="font-bold">
                                      {fmt(video.engagementRatio, 2)}x
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div>
                                <h4 className="font-semibold text-gray-900 mb-2">
                                  Mega Score
                                </h4>
                                <div className="space-y-2 text-xs">
                                  <div>
                                    <div className="font-mono">
                                      <span className="text-gray-600">
                                        Mega Score =
                                      </span>{' '}
                                      <span className="font-bold text-orange-600">
                                        {fmt(video.megaScore, 2)}
                                      </span>
                                    </div>
                                    <div className="text-gray-600 mt-1">
                                      Weighted geometric mean of: Discussion ({weights.discussion.toFixed(1)}), Virality ({weights.reach.toFixed(1)}), Engagement ({weights.quality.toFixed(1)}), Evergreen ({weights.longevity.toFixed(1)}). Parts shown as — are left out.
                                    </div>
                                  </div>
                                  <div className="font-mono text-xs">
                                    <div>
                                      <span className="text-gray-600">Discussion (CPD vs age peers) =</span> {fmt(video.cpdRatio, 2)}x
                                    </div>
                                    <div>
                                      <span className="text-gray-600">Virality (Views vs age peers) =</span> {fmt(video.viewsRatio, 2)}x
                                    </div>
                                    <div>
                                      <span className="text-gray-600">Engagement (vs channel median) =</span> {fmt(video.engagementRatio, 2)}x
                                    </div>
                                    <div>
                                      <span className="text-gray-600">Evergreen (Sustained Quality) =</span> {fmt(video.sustainedQuality, 2)}x
                                    </div>
                                  </div>
                                </div>
                              </div>

                              <div>
                                <h4 className="font-semibold text-gray-900 mb-2">
                                  Quality Scores
                                </h4>
                                <div className="space-y-2 text-xs">
                                  <div>
                                    <div className="font-mono">
                                      <span className="text-gray-600">
                                        Great Quality Score =
                                      </span>{' '}
                                      cbrt({fmt(video.cpdRatio, 2)} (cpd ratio)
                                      × {fmt(video.cpvRatio, 2)} (cpv ratio) ×{' '}
                                      {fmt(video.lpvRatio, 2)} (lpv ratio)) ={' '}
                                      <span className="font-bold">
                                        {fmt(video.greatQuality, 2)}
                                      </span>
                                    </div>
                                    <div className="text-gray-600 mt-1">
                                      Geometric mean of three ratios to the
                                      channel median. 2.0 means twice the
                                      median on average across all three.
                                    </div>
                                  </div>

                                  <div>
                                    <div className="font-mono">
                                      <span className="text-gray-600">
                                        Hidden Gem V2 =
                                      </span>{' '}
                                      robust z of engagement left over after
                                      views ={' '}
                                      <span className="font-bold">
                                        {fmt(video.hiddenGemV2, 2)}
                                      </span>
                                    </div>
                                    <div className="text-gray-600 mt-1">
                                      How far engagement beats what this
                                      video's view count predicts on this
                                      channel. Only videos below the median
                                      views for their age score.
                                    </div>
                                  </div>

                                  <div>
                                    <div className="font-mono">
                                      <span className="text-gray-600">
                                        Sustained Quality =
                                      </span>{' '}
                                      sqrt({fmt(video.viewsRatio, 2)} (views
                                      ratio) × {fmt(video.engagementRatio, 2)}{' '}
                                      (eng ratio)) ={' '}
                                      <span className="font-bold">
                                        {fmt(video.sustainedQuality, 2)}
                                      </span>
                                    </div>
                                    <div className="text-gray-600 mt-1">
                                      Videos 6+ months old that out-draw videos
                                      of the same age and keep engagement up.
                                      Newer videos show a dash.
                                    </div>
                                  </div>

                                  <div>
                                    <div className="font-mono">
                                      <span className="text-gray-600">
                                        Quality Percentile =
                                      </span>{' '}
                                      {fmt(video.qualityPercentile, 1)}%
                                    </div>
                                    <div className="text-gray-600 mt-1">
                                      Where this video ranks among the
                                      channel's videos by adjusted engagement
                                      (ties share a rank).
                                    </div>
                                  </div>
                                </div>
                              </div>

                              <div>
                                <h4 className="font-semibold text-gray-900 mb-2">
                                  Normalized Scores
                                </h4>
                                <div className="space-y-2 text-xs">
                                  <div>
                                    <div className="font-mono">
                                      <span className="text-gray-600">
                                        Power CPD =
                                      </span>{' '}
                                      {fmtCount(video.comments, 'off')} comments ÷
                                      sqrt({fmt(video.daysAgo, 1)} days) ={' '}
                                      <span className="font-bold">
                                        {fmt(video.powerCpd, 4)}
                                      </span>
                                    </div>
                                    <div className="text-gray-600 mt-1">
                                      Like CPD with a gentler age penalty, so
                                      older videos aren't buried.
                                    </div>
                                  </div>

                                  <div>
                                    <div className="font-mono">
                                      <span className="text-gray-600">
                                        Z-Score Engagement =
                                      </span>{' '}
                                      ({fmt(video.engShrunk, 6)} -{' '}
                                      {fmt(channelAverages.medEngagement, 6)}
                                      ) ÷{' '}
                                      {fmt(channelAverages.engagementSpread, 6)}{' '}
                                      ={' '}
                                      <span className="font-bold">
                                        {fmt(video.zEngagement, 2)}
                                      </span>
                                    </div>
                                    <div className="text-gray-600 mt-1">
                                      Distance from the channel median in
                                      robust standard deviations (MAD based),
                                      so a few odd videos can't skew it.
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                         </div>
                        </div>
                      </div>
                    ))}
                    </div>
                  );
                })()}
              </div>

              {videos.length > 0 && (
                <div className="mt-4 text-center text-gray-600">
                  Showing ranks {currentPage * videosPerPage + 1}-
                {Math.min(
                  (currentPage + 1) * videosPerPage,
                  sortedMinimal.length,
                )}{' '}
                of {sortedMinimal.length} videos (Page {currentPage + 1})
                <div className="mt-2 flex justify-center gap-2">
                  <button
                    onClick={() => {
                      if (currentPage > 0) {
                        setCurrentPage(currentPage - 1);
                      }
                    }}
                    disabled={currentPage === 0}
                    className="px-4 py-2 bg-gray-600 text-white rounded disabled:bg-gray-300"
                  >
                    Previous 50
                  </button>
                  <button
                    onClick={() => {
                      const newPage = currentPage + 1;
                      if (newPage * videosPerPage < sortedMinimal.length) {
                        if (newPage % 3 === 0) {
                          alert(
                            "You've loaded several pages—continued browsing may increase memory usage. Continue at your own risk or reduce 'Max Videos to Analyze'.",
                          );
                        }

                        setCurrentPage(newPage);
                      }
                    }}
                    disabled={
                      (currentPage + 1) * videosPerPage >= sortedMinimal.length
                    }
                    className="px-4 py-2 bg-red-600 text-white rounded disabled:bg-gray-300"
                  >
                    Next 50
                  </button>
                </div>
              </div>
                )}
            </div>

            <div className="bg-white rounded-2xl shadow-xl p-6">
              <h3 className="text-lg font-bold text-gray-900 mb-4 flex items-center gap-2">
                <Info className="w-5 h-5" />
                Understanding The Metrics
              </h3>

              <div className="grid md:grid-cols-2 gap-6 text-sm">
                <div className="space-y-4">
                  <div>
                    <h4 className="font-semibold text-blue-600 mb-2">
                      Comments Per Day (CPD)
                    </h4>
                    <p className="text-gray-700 mb-1">
                      <strong>Formula:</strong> Total Comments ÷ Days Since
                      Published
                    </p>
                    <p className="text-gray-600">
                      Shows discussion velocity. Comments arrive mostly in a
                      video's first days, so raw CPD favours new uploads; the
                      CPD Ratio compares each video with others of a similar
                      age instead.
                    </p>
                  </div>

                  <div>
                    <h4 className="font-semibold text-purple-600 mb-2">
                      Comments Per View (CPV)
                    </h4>
                    <p className="text-gray-700 mb-1">
                      <strong>Formula:</strong> Total Comments ÷ Total Views
                    </p>
                    <p className="text-gray-600">
                      Measures discussion intensity. Typical values are
                      0.001-0.01 (0.1%-1%). Higher means viewers are compelled
                      to discuss.
                    </p>
                  </div>

                  <div>
                    <h4 className="font-semibold text-green-600 mb-2">
                      Likes Per View (LPV)
                    </h4>
                    <p className="text-gray-700 mb-1">
                      <strong>Formula:</strong> Total Likes ÷ Total Views
                    </p>
                    <p className="text-gray-600">
                      Virality indicator. Typical values are 0.02-0.08 (2%-8%).
                      Higher means content resonates strongly.
                    </p>
                  </div>

                  <div>
                    <h4 className="font-semibold text-orange-600 mb-2">
                      Engagement Rate
                    </h4>
                    <p className="text-gray-700 mb-1">
                      <strong>Formula:</strong> (Likes + Comments) ÷ Views
                    </p>
                    <p className="text-gray-600">
                      Overall engagement combining both actions. Rankings and
                      badges use an adjusted rate that pulls low-view videos
                      toward the channel rate, so a few views can't fake a
                      high score. Hidden likes or disabled comments show as
                      unknown and are left out of the baselines.
                    </p>
                  </div>

                  <div>
                    <h4 className="font-semibold text-pink-600 mb-2">
                      ⭐ Mega Score
                    </h4>
                    <p className="text-gray-700 mb-1">
                      <strong>Formula:</strong> (CPD Ratio<sup>w</sup> × Views Ratio<sup>w</sup> × Engagement Ratio<sup>w</sup> × Sustained Quality<sup>w</sup>)<sup>1/Σw</sup>
                    </p>
                    <p className="text-gray-600 mb-2">
                      Combines discussion and virality (both vs videos of a
                      similar age), engagement (vs the channel median) and
                      evergreen (Sustained Quality, 6+ month videos only).
                      Each part is 1 for a typical video, so the score is too.
                      Unknown parts (comments off, hidden likes, too young for
                      evergreen) are left out rather than counted as zero. A
                      zero part counts as 0.05. Weights default to 1.0 and can
                      be tuned.
                    </p>
                    <p className="text-gray-700 mb-1">
                      <strong>Interpretation:</strong>
                    </p>
                    <ul className="text-gray-600 text-xs space-y-0.5">
                      <li>&lt; 0.5 = Well below | 0.5-0.8 = Below</li>
                      <li>0.8-1.25 = Typical | 1.25-2.5 = Above</li>
                      <li>2.5-5.0 = Excellent | &gt; 5.0 = Exceptional</li>
                    </ul>
                    <p className="text-gray-700 mt-2">
                      <strong>Tagged when:</strong> Score &gt; 2.5 (⭐ Top Pick)
                    </p>
                  </div>

                  <div>
                    <h4 className="font-semibold text-teal-600 mb-2">
                      ⚡ Power CPD
                    </h4>
                    <p className="text-gray-700 mb-1">
                      <strong>Formula:</strong> Comments ÷ sqrt(Days Since
                      Published)
                    </p>
                    <p className="text-gray-600 mb-2">
                      Like CPD with a square-root age penalty instead of a
                      linear one, so older videos aren't buried.
                    </p>
                    <p className="text-gray-700">
                      <strong>Tagged when:</strong> Score &gt; 2× the channel
                      median
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <h4 className="font-semibold text-red-600 mb-2">
                      🎬 Great Quality Score
                    </h4>
                    <p className="text-gray-700 mb-1">
                      <strong>Formula:</strong> cbrt(CPD Ratio × CPV Ratio ×
                      LPV Ratio)
                    </p>
                    <p className="text-gray-600 mb-2">
                      Geometric mean of three ratios to the channel median.
                      Videos must perform well across all dimensions.
                    </p>
                    <p className="text-gray-700">
                      <strong>Tagged when:</strong> Score &gt; 2.0 (twice the
                      median on average across all three)
                    </p>
                  </div>

                  <div>
                    <h4 className="font-semibold text-yellow-600 mb-2">
                      💎 Hidden Gem V2
                    </h4>
                    <p className="text-gray-700 mb-1">
                      <strong>Formula:</strong> robust z of (log engagement −
                      expected log engagement for its view count)
                    </p>
                    <p className="text-gray-600 mb-2">
                      Fits how engagement varies with views on this channel,
                      then finds videos that beat the fit. Only videos below
                      the median views for their age score, and videos under
                      100 views are too noisy to judge.
                    </p>
                    <p className="text-gray-700">
                      <strong>Tagged when:</strong> Score &gt; 2.0 (engagement
                      exceeds what views suggest)
                    </p>
                  </div>

                  <div>
                    <h4 className="font-semibold text-cyan-600 mb-2">
                      ⏰ Sustained Quality
                    </h4>
                    <p className="text-gray-700 mb-1">
                      <strong>Formula:</strong> sqrt(Views Ratio × Engagement
                      Ratio), for videos 6+ months old
                    </p>
                    <p className="text-gray-600 mb-2">
                      Older videos that out-draw videos of the same age while
                      keeping engagement up. YouTube only reports lifetime
                      totals, so this can't separate a big launch from a long
                      tail; treat it as a pointer to evergreen content.
                    </p>
                    <p className="text-gray-700">
                      <strong>Tagged when:</strong> Score &gt; 2.0
                    </p>
                  </div>

                  <div>
                    <h4 className="font-semibold text-emerald-600 mb-2">
                      🏆 Quality Percentile
                    </h4>
                    <p className="text-gray-700 mb-1">
                      <strong>Formula:</strong> percentile_rank(Adjusted
                      Engagement) × 100
                    </p>
                    <p className="text-gray-600 mb-2">
                      Video's rank by adjusted engagement as a percentage,
                      with tied videos sharing the middle of their rank.
                    </p>
                    <p className="text-gray-700">
                      <strong>Tagged when:</strong> Percentile ≥ 90 (top 10%
                      of channel)
                    </p>
                  </div>

                  <div>
                    <h4 className="font-semibold text-purple-600 mb-2">
                      ⚖️ Z-Score Engagement
                    </h4>
                    <p className="text-gray-700 mb-1">
                      <strong>Formula:</strong> (Adjusted Engagement − Median) ÷
                      robust Std Dev (1.4826 × MAD)
                    </p>
                    <p className="text-gray-600 mb-2">
                      Standardizes engagement across videos. Median and MAD
                      replace mean and standard deviation, so a few odd videos
                      can't skew everyone else's score.
                    </p>
                    <p className="text-gray-700">
                      <strong>Tagged when:</strong> Score &gt; 2 (2+ robust
                      standard deviations above the median)
                    </p>
                  </div>

                  <div className="bg-blue-50 p-3 rounded border border-blue-200">
                    <p className="text-xs text-blue-900">
                      <strong>Note on Ratios:</strong> All "ratio" metrics
                      compare a video with the channel median. Views and CPD
                      ratios compare with videos of a similar age, because
                      both grow with time. A ratio of 2.0 means twice the
                      median for that metric.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-6 border-t border-gray-200">
                <h3 className="text-lg font-bold text-gray-900 mb-4">
                  Outlier Filter Explanations
                </h3>
                <div className="grid md:grid-cols-2 gap-6 text-sm">
                  <div className="space-y-4">
                    <div>
                      <h4 className="font-semibold text-red-600 mb-2">
                        🔥 Viral Outliers
                      </h4>
                      <p className="text-gray-700 mb-1">
                        <strong>Criteria:</strong> Videos with 5x+ the median views of videos of a similar age
                      </p>
                      <p className="text-gray-600 mb-1">
                        <strong>What it identifies:</strong> Videos that exceeded typical channel virality
                      </p>
                      <p className="text-gray-600">
                        <strong>Use case:</strong> Find breakthrough moments in channel history
                      </p>
                    </div>

                    <div>
                      <h4 className="font-semibold text-purple-600 mb-2">
                        ⚡ Engagement Outliers
                      </h4>
                      <p className="text-gray-700 mb-1">
                        <strong>Criteria:</strong> Adjusted engagement 3+ robust standard deviations above the channel median (Z-Score &gt; 3)
                      </p>
                      <p className="text-gray-600 mb-1">
                        <strong>What it identifies:</strong> Exceptionally engaging videos relative to channel norm
                      </p>
                      <p className="text-gray-600">
                        <strong>Use case:</strong> Study what drives abnormally high audience interaction
                      </p>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <h4 className="font-semibold text-blue-600 mb-2">
                        💬 Comment Outliers
                      </h4>
                      <p className="text-gray-700 mb-1">
                        <strong>Criteria:</strong> Videos with 10x+ the median Comments Per Day of videos of a similar age (CPD ratio &gt; 10)
                      </p>
                      <p className="text-gray-600 mb-1">
                        <strong>What it identifies:</strong> Videos that sparked disproportionate discussion
                      </p>
                      <p className="text-gray-600">
                        <strong>Use case:</strong> Find controversial, discussion-driving, or highly debated content
                      </p>
                    </div>

                    <div>
                      <h4 className="font-semibold text-orange-600 mb-2">
                        📉 Underperformers
                      </h4>
                      <p className="text-gray-700 mb-1">
                        <strong>Criteria:</strong> Adjusted engagement 2+ robust standard deviations below the channel median (Z-Score &lt; -2)
                      </p>
                      <p className="text-gray-600 mb-1">
                        <strong>What it identifies:</strong> Videos that underperformed audience engagement expectations
                      </p>
                      <p className="text-gray-600">
                        <strong>Use case:</strong> Identify what content doesn't resonate with audience; avoid patterns
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* API Key Management Modal */}
      {showApiKeyModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-xl p-6 max-w-md w-full">
            <h3 className="text-xl font-bold text-gray-900 mb-4">
              API Key Management
            </h3>
            
            <div className="mb-4">
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Current API Key (Masked)
              </label>
              <div className="px-4 py-3 bg-gray-100 rounded-lg font-mono text-sm text-gray-700 break-all">
                {getMaskedApiKey()}
              </div>
            </div>

            <div className="space-y-3">
              <button
                onClick={clearApiKey}
                className="w-full bg-red-600 text-white px-4 py-3 rounded-lg font-semibold hover:bg-red-700 transition"
              >
                Clear API Key & Return to Login
              </button>

              <button
                onClick={() => setShowApiKeyModal(false)}
                className="w-full bg-gray-200 text-gray-700 px-4 py-3 rounded-lg font-semibold hover:bg-gray-300 transition"
              >
                Cancel
              </button>
            </div>

            <div className="mt-4 text-xs text-gray-500">
              <p>
                Clearing your API key will remove it from browser storage and return you to the login screen.
                Any unsaved analysis data will be lost.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default YouTubeAnalyzer;
