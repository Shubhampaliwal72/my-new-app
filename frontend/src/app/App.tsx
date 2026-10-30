import { electronBridge } from '../integrations/electron/bridge';
import ErrorBoundary from './ErrorBoundary';
import MessengerPage from './MessengerPage';
import FirstRunGate from '../features/onboarding/FirstRunGate';
import Notifications from '../components/ui/Notifications';
export default function App() { return <Notifications><div onDragOver={event=>{if(Array.from(event.dataTransfer.types).includes('Files'))event.preventDefault()}} onDrop={event=>{if(Array.from(event.dataTransfer.types).includes('Files'))event.preventDefault()}} className="desktop-shell" data-window-controls={electronBridge.platform === 'win32' ? 'overlay' : undefined}><ErrorBoundary><FirstRunGate><MessengerPage /></FirstRunGate></ErrorBoundary></div></Notifications> }
