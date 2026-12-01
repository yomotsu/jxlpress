// api.js waits for cross-origin isolation (top-level await), and a static sibling import would let
// renderer.js run before window.api exists. Import them one after the other instead.
await import( './api.js' );
await import( '../renderer/renderer.js' );
