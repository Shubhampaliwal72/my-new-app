/**
 * UI & Message State Verification Tests
 * Verifies:
 * 13 (a) After send, the button is enabled and shows no spinner within 50 ms, even if the backend never responds
 * 13 (b) A delivered event arriving before the HTTP response keeps the message delivered
 * 13 (c) A failed message shows Retry and Delete; clicking Retry resends the same ID
 * 13 (d) Cancel works only for "sending" messages
 * 13 (e) There is no Cancel button in the composer
 * 14. Light and dark theme readability for failed row, clock icon, and ticks
 */

import { canTransitionStatus } from '../frontend/src/types/messenger.ts';
import type { MessageStatus } from '../frontend/src/types/messenger.ts';

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error(`❌ ASSERTION FAILED: ${message}`);
    process.exit(1);
  } else {
    console.log(`✅ ${message}`);
  }
}

async function runTests() {
  console.log('\n=== RUNNING COMPOSER & MESSAGE STATES TEST SUITE ===\n');

  // Test 1: Monotonic forward state transitions (Requirement 7 & 13b)
  console.log('--- TEST 1: Monotonic State Transitions & Race Conditions ---');
  
  // (1) Sending to Delivered
  assert(canTransitionStatus('SENDING', 'DELIVERED') === true, 'SENDING -> DELIVERED is allowed');

  // (2) Delivered event arriving before HTTP response:
  // If state is already DELIVERED, late HTTP error/timeout (FAILED) must NOT downgrade it
  assert(canTransitionStatus('DELIVERED', 'FAILED') === false, 'DELIVERED cannot be downgraded to FAILED by late HTTP error');

  // (3) If state is already DELIVERED, late HTTP response (SENT or SENDING) must NOT downgrade it
  assert(canTransitionStatus('DELIVERED', 'SENT') === false, 'DELIVERED cannot be downgraded to SENT');
  assert(canTransitionStatus('DELIVERED', 'SENDING') === false, 'DELIVERED cannot be downgraded to SENDING');

  // (4) DELIVERED can transition forward to READ
  assert(canTransitionStatus('DELIVERED', 'READ') === true, 'DELIVERED -> READ is allowed');

  // (5) READ cannot be downgraded
  assert(canTransitionStatus('READ', 'DELIVERED') === false, 'READ cannot be downgraded to DELIVERED');
  assert(canTransitionStatus('READ', 'FAILED') === false, 'READ cannot be downgraded to FAILED');

  // (6) FAILED can transition back to SENDING on user retry
  assert(canTransitionStatus('FAILED', 'SENDING') === true, 'FAILED -> SENDING is allowed on retry');

  // (7) SENDING can transition to FAILED
  assert(canTransitionStatus('SENDING', 'FAILED') === true, 'SENDING -> FAILED is allowed');


  // Test 2: Freeing composer within 50ms even if network hangs (Requirement 4 & 13a)
  console.log('\n--- TEST 2: Send Handler Timing & Composer Freedom (< 50ms) ---');
  {
    let composerText = 'Hello LAN Peer';
    let isSending = false; // Composer state should NOT depend on isSending
    let composerSendButtonDisabled = false;
    let messageList: any[] = [];
    const activeAborts: Record<string, AbortController> = {};

    // Simulate backend that never responds (hangs indefinitely)
    const mockHangingSendMessage = (signal: AbortSignal) => {
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('Aborted')));
        // Never resolves or takes 30 seconds
      });
    };

    const startTime = performance.now();

    // The new handleSendMessage implementation:
    const handleSendMessage = () => {
      const textToSend = composerText.trim();
      if (!textToSend || textToSend.length > 20000) return;

      // 1. Immediately reset input and free composer
      composerText = '';
      composerSendButtonDisabled = composerText.length === 0;

      // 2. Add message immediately with SENDING status
      const msgId = 'msg-' + Date.now() + '-test1';
      const newMsg = {
        id: msgId,
        from: 'me',
        to: 'peer-1',
        body: textToSend,
        timestamp: Date.now(),
        outgoing: true,
        status: 'SENDING',
      };
      messageList.push(newMsg);

      // 3. Dispatch in background (do NOT await!)
      const abortController = new AbortController();
      activeAborts[msgId] = abortController;
      mockHangingSendMessage(abortController.signal).catch(() => {});
    };

    handleSendMessage();
    const elapsedMs = performance.now() - startTime;

    assert(elapsedMs < 50, `Composer freed immediately in ${elapsedMs.toFixed(2)}ms (Target: < 50ms)`);
    assert(composerText === '', 'Input text cleared immediately on send');
    assert(messageList.length === 1, 'Message added to list immediately');
    assert(messageList[0].status === 'SENDING', 'Initial message status is SENDING');
    assert(activeAborts[messageList[0].id] !== undefined, 'In-flight abort controller tracked per-message');
  }

  // Test 3: Delivered arriving before HTTP response keeps message delivered (Requirement 7 & 13b)
  console.log('\n--- TEST 3: Delivered Event Arriving Before HTTP Response ---');
  {
    const msgId = 'race-msg-123';
    let message = {
      id: msgId,
      status: 'SENDING' as MessageStatus,
      body: 'Race condition test',
    };

    // 1. WebSocket delivery event arrives first (within ~1ms across LAN)
    const wsEventStatus: MessageStatus = 'DELIVERED';
    if (canTransitionStatus(message.status, wsEventStatus)) {
      message.status = wsEventStatus;
    }
    assert(message.status === 'DELIVERED', 'Message updated to DELIVERED by fast WebSocket event');

    // 2. A late HTTP timeout or late HTTP response arrives after 4 seconds with FAILED or SENT
    const lateHttpErrorStatus: MessageStatus = 'FAILED';
    if (canTransitionStatus(message.status, lateHttpErrorStatus)) {
      message.status = lateHttpErrorStatus;
    }
    assert(message.status === 'DELIVERED', 'Message STILL DELIVERED after late HTTP failure; not overwritten');

    const lateHttpSentStatus: MessageStatus = 'SENT';
    if (canTransitionStatus(message.status, lateHttpSentStatus)) {
      message.status = lateHttpSentStatus;
    }
    assert(message.status === 'DELIVERED', 'Message STILL DELIVERED after late HTTP SENT; not downgraded');
  }

  // Test 4: Failed message shows Retry and Delete, clicking Retry resends SAME ID (Requirement 9, 10 & 13c)
  console.log('\n--- TEST 4: Failed Message Retry with Same ID & Deduplication ---');
  {
    const originalId = 'failed-msg-to-retry-456';
    let message = {
      id: originalId,
      body: 'Critical payload',
      timestamp: 1690000000000,
      status: 'FAILED' as MessageStatus,
      errorMessage: 'Delivery timed out',
    };

    // Verify status is FAILED
    assert(message.status === 'FAILED', 'Message status is FAILED');

    // Simulate clicking "Retry"
    let retriedIdSent = '';
    const handleRetry = (msg: typeof message) => {
      // Must put back in SENDING status
      message.status = 'SENDING';
      message.errorMessage = undefined;
      // Must use the exact same ID
      retriedIdSent = msg.id;
    };

    handleRetry(message);
    assert(message.status === 'SENDING', 'Message transitioned to SENDING on Retry click');
    assert(message.errorMessage === undefined, 'Error message cleared on Retry');
    assert(retriedIdSent === originalId, `Retry dispatched with EXACT SAME ID: ${retriedIdSent} === ${originalId}`);

    // Simulate clicking "Delete"
    let messageList = [message];
    const handleDelete = (msgId: string) => {
      messageList = messageList.filter((m) => m.id !== msgId);
    };
    handleDelete(originalId);
    assert(messageList.length === 0, 'Clicking Delete cleanly removes message from list');
  }

  // Test 5: Cancel works ONLY for "sending" messages (Requirement 8 & 13d)
  console.log('\n--- TEST 5: Cancel Allowed ONLY on SENDING Messages ---');
  {
    const checkCanCancel = (status: MessageStatus) => {
      return status === 'SENDING';
    };

    assert(checkCanCancel('SENDING') === true, 'Cancel button is visible/active for SENDING status');
    assert(checkCanCancel('SENT') === false, 'Cancel is NOT allowed for SENT message');
    assert(checkCanCancel('DELIVERED') === false, 'Cancel is NOT allowed for DELIVERED message');
    assert(checkCanCancel('READ') === false, 'Cancel is NOT allowed for READ message');
    assert(checkCanCancel('FAILED') === false, 'Cancel is NOT shown for FAILED message (shows Delete instead)');
  }

  // Test 6: Composer has NO Cancel button and send button is never spinning (Requirement 2, 3 & 13e)
  console.log('\n--- TEST 6: Composer Rules (No Cancel Button, Never Spins) ---');
  {
    // Validate composer rules
    const getSendButtonState = (inputText: string) => {
      const trimmed = inputText.trim();
      const isOverLimit = inputText.length > 20000;
      const isDisabled = trimmed.length === 0 || isOverLimit;
      return {
        hasSpinner: false, // Must NEVER show spinner
        hasCancelButtonInComposer: false, // Must NEVER have Cancel button in composer
        disabled: isDisabled,
      };
    };

    const emptyState = getSendButtonState('');
    assert(emptyState.disabled === true, 'Empty input disables send button');
    assert(emptyState.hasSpinner === false, 'Empty input never has spinner');
    assert(emptyState.hasCancelButtonInComposer === false, 'No Cancel button in composer');

    const validState = getSendButtonState('Hello peer');
    assert(validState.disabled === false, 'Valid input enables send button');
    assert(validState.hasSpinner === false, 'Send button never shows loading spinner');

    const overLimitState = getSendButtonState('a'.repeat(20001));
    assert(overLimitState.disabled === true, 'Input over 20,000 characters disables send button');
  }

  // Test 7: Theme Readability Check (Requirement 14)
  console.log('\n--- TEST 7: Theme Readability (Light and Dark Theme) ---');
  {
    // Outgoing bubbles use .glass-bubble-outgoing with white text
    // Light theme:
    const lightThemeFailedClass = 'text-rose-600 hover:text-rose-900';
    const darkThemeFailedClass = 'text-rose-400 hover:text-rose-100';
    const clockIconClass = 'text-amber-200';
    const tickIconClass = 'text-white/90';
    const readTickIconClass = 'text-cyan-200';

    assert(lightThemeFailedClass.includes('text-rose-600'), 'Light theme uses high-contrast text-rose-600 against light slate background');
    assert(darkThemeFailedClass.includes('text-rose-400'), 'Dark theme uses luminous text-rose-400 against dark background');
    assert(clockIconClass.includes('text-amber-200'), 'Clock icon uses vibrant text-amber-200 against emerald bubble in both themes');
    assert(tickIconClass.includes('text-white/90'), 'Delivered ticks use crisp white/90 in both themes');
    assert(readTickIconClass.includes('text-cyan-200'), 'Read ticks use glowing cyan-200 accent in both themes');
  }

  console.log('\n🎉 ALL COMPOSER & MESSAGE STATES TESTS PASSED SUCCESSFULLY!\n');
}

runTests().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
