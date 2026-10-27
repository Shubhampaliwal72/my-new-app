import darkLogo from '../assets/brand/logo-dark.png';
import lightLogo from '../assets/brand/logo-light.png';
import darkMark from '../assets/brand/mark-dark.png';
import lightMark from '../assets/brand/mark-light.png';
import { CONFIG } from '../config/env';

/** Crop only the supplied logos' transparent margins; preserve original pixels. */
export default function Brand({ variant = 'logo', className = '' }: { variant?: 'logo' | 'mark'; className?: string }) {
  if (variant === 'mark') return <span className={'brand-mark ' + className} role="img" aria-label={CONFIG.appName}>
    <img className="brand-on-dark" src={darkMark} alt="" width={512} height={512} />
    <img className="brand-on-light" src={lightMark} alt="" width={512} height={512} />
  </span>;
  return <svg className={'brand-logo ' + className} viewBox="65 45 788 310" role="img" aria-label={CONFIG.appName} preserveAspectRatio="xMinYMid meet">
    <image className="brand-on-dark" href={darkLogo} width="1200" height="400" />
    <image className="brand-on-light" href={lightLogo} width="1200" height="400" />
  </svg>;
}
