import type { Metadata } from 'next';
import '../styles/globals.scss';
import { ThemeProvider } from '../context/ThemeContext';

export const metadata: Metadata = {
  title: 'LAN Messenger',
  description: 'P2P LAN Desktop Messenger',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="bg-bg text-fg min-h-screen antialiased select-none overflow-hidden">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
