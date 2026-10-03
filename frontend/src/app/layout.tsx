import type { Metadata } from 'next';
import '../styles/globals.scss';
import ClientProviders from '../components/ClientProviders';

export const metadata: Metadata = {
  title: 'Lymora LAN',
  description: 'Secure, serverless peer-to-peer desktop LAN messenger',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="bg-bg text-fg min-h-screen antialiased select-none overflow-hidden">
        <ClientProviders>{children}</ClientProviders>
      </body>
    </html>
  );
}
