import { fakeMatchMedia } from './dom'

// jsdom answers media queries for a 1024px window, which is neither the desktop nor the
// phone layout. Every test file starts with no query matching (the desktop layout) and
// picks a width with fakeMatchMedia where the layout matters.
fakeMatchMedia()
