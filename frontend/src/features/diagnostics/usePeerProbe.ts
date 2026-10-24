import { useState } from "react";
import { CONFIG } from "../../config/env";
import { messengerApi } from "../../services/api";
import { errorMessage } from '../../types/guards';
import type { Peer } from "../../types/messenger";
import type { usePeers } from '../contacts/usePeers';

type Options = Pick<ReturnType<typeof usePeers>, 'myProfile'>;

export function usePeerProbe({ myProfile }: Options) {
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
    localIp?: string;
    subnetMatch?: boolean;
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

      const localIp = myProfile.ipAddress || '127.0.0.1';
      const targetIp = targetPeer.ipAddress;
      const localSubnet = localIp.split('.').slice(0, 3).join('.');
      const targetSubnet = targetIp.split('.').slice(0, 3).join('.');
      const subnetMatch =
        localIp !== '127.0.0.1' && targetIp !== '127.0.0.1' && localSubnet === targetSubnet;

      setProbeResult({
        ...res,
        localIp,
        subnetMatch,
      });
    } catch (err: unknown) {
      setProbeResult({
        success: false,
        host: targetPeer.ipAddress,
        port: targetPeer.tcpPort || CONFIG.tcpMessagePort,
        error: errorMessage(err, 'Probe execution failed'),
        localIp: myProfile.ipAddress,
        subnetMatch: false,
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
