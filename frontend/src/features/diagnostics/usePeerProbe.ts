import { useState } from "react";
import { CONFIG } from "../../config/env";
import { messengerApi } from "../../services/api";
import { errorMessage } from '../../types/guards';
import type { Peer } from "../../types/messenger";
import type { usePeers } from '../contacts/usePeers';

type Options = Pick<ReturnType<typeof usePeers>, 'myProfile'>;

export function usePeerProbe(_options: Options) {
  const [diagnosePeerModal, setDiagnosePeerModal] = useState<Peer | null>(null);

  const [isProbingPeer, setIsProbingPeer] = useState(false);

  const [probeResult, setProbeResult] = useState<{
    success: boolean;
    host: string;
    port: number;
    latencyMs?: number;
    error?: string | null;
    code?: string;
    message?: string;
  } | null>(null);

  const [copiedDiagCommand, setCopiedDiagCommand] = useState(false);

  const [copiedTestNetCommand, setCopiedTestNetCommand] = useState(false);

  const handleRunPeerDiagnostic = async (targetPeer: Peer) => {
    setDiagnosePeerModal(targetPeer);
    setIsProbingPeer(true);
    setProbeResult(null);
    setCopiedDiagCommand(false);
    setCopiedTestNetCommand(false);

    try {
      const targetPort = targetPeer.tcpPort || CONFIG.tcpMessagePort;
      const res = await messengerApi.probePeer(targetPeer.ipAddress, targetPort);

      setProbeResult(res);
    } catch (err: unknown) {
      setProbeResult({
        success: false,
        host: targetPeer.ipAddress,
        port: targetPeer.tcpPort || CONFIG.tcpMessagePort,
        error: errorMessage(err, 'Probe execution failed'),
      });
    } finally {
      setIsProbingPeer(false);
    }
  };
  return {
    diagnosePeerModal,
    setDiagnosePeerModal,
    isProbingPeer,
    probeResult,
    copiedDiagCommand,
    setCopiedDiagCommand,
    copiedTestNetCommand,
    setCopiedTestNetCommand,
    handleRunPeerDiagnostic
  };
}
