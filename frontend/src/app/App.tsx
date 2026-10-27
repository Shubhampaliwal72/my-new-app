import ErrorBoundary from './ErrorBoundary';
import MessengerPage from './MessengerPage';
import FirstRunGate from '../features/onboarding/FirstRunGate';
export default function App() { return <ErrorBoundary><FirstRunGate><MessengerPage /></FirstRunGate></ErrorBoundary> }
