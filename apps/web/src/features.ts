// Explicit opt-in for the new employment navigation in production builds.
export const progressUxEnabled = import.meta.env.DEV || import.meta.env.VITE_PROGRESS_FRONTEND_ENABLED === 'true'
