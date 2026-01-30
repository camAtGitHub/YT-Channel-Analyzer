# AGENTS.md

This file contains guidelines for AI coding agents working on the YouTube Channel Analyzer project.

## Build/Lint/Test Commands

### Development
- **Install dependencies**: `npm install`
- **Dev Server**: `npm run dev` - starts Vite dev server on localhost:5173
- **Build**: `npm run build` - Vite production build + postbuild
  - Creates `dist/` folder with standard Vite output
  - Creates `YT-Channel-Analyzer_compiled.html` - standalone inlined HTML file
- **Preview**: `npm run preview` - preview built app from `dist/`

### Linting & Testing
- **No lint/test scripts configured** - codebase lacks ESLint/Prettier/testing setup
- Type checking is handled by TypeScript compiler during build
- No single test runner available (no test framework installed)

### CI/CD
- GitHub Actions workflow in `.github/workflows/build.yml` automatically:
  - Triggers on pushes to main/master affecting source files
  - Installs dependencies with `npm ci`
  - Runs `npm run build`
  - Commits updated `YT-Channel-Analyzer_compiled.html` back to repo

## Project Structure

```
/home/cam/repos/YT-channel-analyzer/
├── src/
│   ├── main.tsx           # React app entry point
│   └── YouTubeAnalyzer.tsx # Main component (single-file app)
├── index.html             # HTML template with Tailwind CDN
├── package.json           # Dependencies and scripts
├── vite.config.ts         # Vite + singlefile plugin config
├── tsconfig.json          # TypeScript config (ES2020, strict mode)
├── dist/                  # Build output (gitignored)
└── YT-Channel-Analyzer_compiled.html  # Standalone compiled output
```

## Code Style Guidelines

### Language & Framework
- **TypeScript** with React 19
- **Vite** for build tooling
- **Tailwind CSS** via CDN (no config file)
- **Single-file component architecture** - entire app is in one component

### Imports
Group imports in this order:
1. React imports first
2. Third-party libraries (lucide-react icons)
3. Local imports (minimal - app is mostly self-contained)

Example:
```tsx
import React, { useState, useEffect } from 'react'
import { BarChart3, TrendingUp, MessageSquare } from 'lucide-react'
import YouTubeAnalyzer from './YouTubeAnalyzer'
```

### Formatting
- **No semicolons** at end of statements
- **2-space indentation**
- **Double quotes** for JSX attributes
- **Single quotes** for JavaScript strings
- **No trailing commas** in objects/arrays
- **camelCase** for variables and functions
- **PascalCase** for component names
- **UPPER_CASE** for constants

### TypeScript
- Use **strict mode** (configured in tsconfig.json)
- Avoid `any` type where possible
- Use interfaces for complex object types
- Type all function parameters and return values
- Use type inference for simple cases

Example:
```tsx
interface ChannelInfo {
  title: string
  subscribers: number
  totalVideos: number
}

const analyzeChannel = async (): Promise<void> => {
  // implementation
}
```

### React Patterns
- **Functional components** with hooks only
- Use `useState` for component state
- Use `useEffect` for side effects and data loading
- Prefer destructuring in function parameters
- Keep state updates immutable

Example:
```tsx
const YouTubeAnalyzer = () => {
  const [videos, setVideos] = useState<Video[]>([])
  const [loading, setLoading] = useState(false)
  
  useEffect(() => {
    // Load from localStorage
  }, [])
  
  return <div>...</div>
}
```

### Error Handling
- Use try/catch for async operations
- Set error state for UI feedback
- Log errors to console with descriptive messages
- Validate user input before API calls
- Handle API errors gracefully with user-friendly messages

Example:
```tsx
try {
  const response = await fetch(url)
  const data = await response.json()
  if (data.error) {
    throw new Error(data.error.message)
  }
} catch (err) {
  setError(err.message || 'An error occurred')
  console.error('API error:', err)
}
```

### State Management
- **React hooks only** - no external state management libraries
- Keep state close to where it's used
- Use localStorage for persistence (API keys)
- Batch related state updates
- Use functional updates for state based on previous value

### Styling (Tailwind CSS)
- Use **Tailwind utility classes** exclusively
- No custom CSS files
- Use responsive prefixes (`md:`, `lg:`) for breakpoints
- Group related classes together
- Use arbitrary values sparingly

Example:
```tsx
<div className="min-h-screen bg-gradient-to-br from-red-50 to-pink-50 p-4 md:p-8">
  <div className="max-w-7xl mx-auto bg-white rounded-2xl shadow-xl p-6">
```

### Component Structure
- Single large component architecture (current pattern)
- Keep helper functions within component or as internal utilities
- Use descriptive variable names
- Extract repetitive JSX into mapped arrays

### File Organization
- All source in `src/` directory
- Main component: `YouTubeAnalyzer.tsx`
- Entry point: `main.tsx`
- No subdirectories for components (flat structure)

### Naming Conventions
- **Components**: PascalCase (e.g., `YouTubeAnalyzer`)
- **Functions**: camelCase (e.g., `analyzeChannel`)
- **Variables**: camelCase (e.g., `channelInput`)
- **Constants**: UPPER_CASE (e.g., `videosPerPage`)
- **Interfaces**: PascalCase with descriptive names
- **Event handlers**: prefix with "handle" (e.g., `handleClick`)

### API Integration
- Use native `fetch()` API
- Build query strings with template literals
- Handle pagination with page tokens
- Track API call count for user feedback
- Batch requests where possible (50 items per call)

### Security Considerations
- Store API keys in localStorage (client-side only)
- Mask API keys in UI (show first/last 2 chars only)
- Never log API keys to console
- API key never sent to any server except Google's YouTube API

### Comments
- Add file header comments with project name
- Use inline comments for complex calculations
- Document metric formulas in code
- Keep comments current with code changes

Example:
```tsx
// YT Channel Analyzer
// File: src/YouTubeAnalyzer.tsx

// CPD = Comments Per Day = total comments / days since published
const cpd = comments / daysAgo
```

### Git Commits
- Use descriptive commit messages
- One feature per commit
- Follow conventional commits format if possible
- Include "[skip ci]" in commit messages to skip GitHub Actions when appropriate

## Cursor/Copilot Rules

No Cursor rules (`.cursorrules` or `.cursor/rules/`) or Copilot instructions (`.github/copilot-instructions.md`) found in this repository.

## Build Outputs

The build process creates two artifacts:
1. **dist/** - Standard Vite build output (served by `npm run preview`)
2. **YT-Channel-Analyzer_compiled.html** - Standalone single-file version that can be:
   - Opened directly in browser
   - Hosted on any static web server
   - Shared as a single file
   - Used offline

The compiled HTML uses `vite-plugin-singlefile` to inline all JavaScript and CSS.

## Dependencies

### Production
- react ^19.2.3
- react-dom ^19.2.3
- lucide-react ^0.562.0 (icons)

### Development
- typescript ^5.9.3
- vite ^7.3.0
- @vitejs/plugin-react ^5.1.2
- vite-plugin-singlefile ^2.3.0
- @types/react ^19.2.7
- @types/react-dom ^19.2.3
