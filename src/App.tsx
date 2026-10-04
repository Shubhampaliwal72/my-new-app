/**
 * AI STUDIO PREVIEW BRIDGE
 * ============================================================================
 * DO NOT EDIT APPLICATION LOGIC OR ADD UI CODE IN THIS ROOT FOLDER.
 * The SINGLE SOURCE OF TRUTH for Lymora LAN is located in:
 *    /frontend/src/app/page.tsx
 *
 * This file is purely a minimal passthrough shim required by Google AI Studio
 * to host the live development preview on port 3000.
 * ============================================================================
 */

import React from 'react';
import ChatAppPage from '../frontend/src/app/page';

export default function App() {
  return <ChatAppPage />;
}
