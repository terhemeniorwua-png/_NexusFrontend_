import type { Metadata } from 'next';
import { AuthenticatedShell } from '@/components/layout/AuthenticatedShell';
import { InlineWritingProvider } from '@/components/inline-writing/InlineWritingProvider';
import { AvatarUrlProvider } from '@/providers/AvatarUrlProvider';
import { CallProvider } from '@/providers/CallProvider';
import { SocketProvider } from '@/providers/SocketProvider';
import { WorkspaceProvider } from '@/providers/WorkspaceProvider';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AuthenticatedAppLayout({ children }: { children: React.ReactNode }) {
  return (
    <WorkspaceProvider>
      <AvatarUrlProvider>
        <SocketProvider>
          <CallProvider>
            <InlineWritingProvider>
              <AuthenticatedShell>{children}</AuthenticatedShell>
            </InlineWritingProvider>
          </CallProvider>
        </SocketProvider>
      </AvatarUrlProvider>
    </WorkspaceProvider>
  );
}
