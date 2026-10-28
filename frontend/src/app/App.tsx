import { electronBridge } from '../integrations/electron/bridge';
import ErrorBoundary from './ErrorBoundary';
import MessengerPage from './MessengerPage';
import FirstRunGate from '../features/onboarding/FirstRunGate';
export default function App() { return <div onDragOver={event=>{if(Array.from(event.dataTransfer.types).includes('Files'))event.preventDefault()}} onDrop={event=>{if(Array.from(event.dataTransfer.types).includes('Files'))event.preventDefault()}} className="desktop-shell" data-window-controls={electronBridge.platform === 'win32' ? 'overlay' : undefined}><ErrorBoundary><FirstRunGate><MessengerPage /></FirstRunGate></ErrorBoundary></div> }
