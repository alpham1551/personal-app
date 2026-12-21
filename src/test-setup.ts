import '@testing-library/jest-dom/vitest'

// Preact runs effects after the next frame (rAF or a 35 ms timer). Let a pending frame finish
// before jsdom closes, or the timer calls a cancelAnimationFrame that no longer exists.
afterAll(() => new Promise((resolve) => setTimeout(resolve, 60)))
