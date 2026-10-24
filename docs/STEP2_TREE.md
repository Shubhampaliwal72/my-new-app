# Step 2 measured tree and size inventory

MEASURED from final source, using actual file lines (including comments/blank lines). No generated binaries, node_modules or Go cache are counted. All 130 Go files are below 300 lines. Largest production file: backend-go/internal/transport/pool.go (185); largest including tests: backend-go/internal/integration/characterization_test.go (290).

Root main.go: absent. cmd/messenger/main.go: 39 lines. The unchanged app-config.json and go.mod remain at the root.

```text
backend-go/
  app-config.json [3]
  appconfig.go [21]
  cmd/
    messenger/
      doc.go [3]
      lifecycle.go [56]
      main.go [39]
      wire.go [92]
  go.mod [3]
  internal/
    app/
      doc.go [4]
      messages.go [57]
      ping.go [64]
      profile.go [50]
      queries.go [39]
      service_test.go [127]
      service.go [95]
    architecture/
      dependencies_test.go [146]
      doc.go [3]
    config/
      config_test.go [20]
      config.go [71]
      doc.go [4]
      timings.go [71]
    diagnostics/
      collector.go [165]
      create.go [5]
      doc.go [5]
      memory.go [20]
      observations.go [21]
      ring.go [64]
      snapshot.go [47]
      trace.go [97]
    discovery/
      broadcast.go [74]
      direct.go [35]
      doc.go [6]
      learn.go [46]
      lifecycle.go [144]
      manager.go [102]
      manual.go [49]
      receive.go [135]
      sweep.go [104]
      telemetry.go [22]
      typing.go [43]
    domain/
      connections.go [12]
      discovery.go [7]
      doc.go [3]
      event.go [16]
      hops.go [18]
      message.go [26]
      observation.go [9]
      peer.go [14]
      profile.go [21]
      requests.go [11]
      state.go [29]
      status_test.go [16]
      status.go [64]
      telemetry.go [9]
      typing.go [7]
    events/
      bus_test.go [28]
      bus.go [74]
      doc.go [4]
    httpapi/
      cors.go [28]
      doc.go [4]
      messages.go [76]
      peers.go [64]
      respond.go [25]
      router.go [46]
      settings.go [37]
    integration/
      characterization_test.go [290]
      contracts_outbound_test.go [80]
      contracts_test.go [257]
      delivery1_test.go [215]
      diagnostic_composition_test.go [19]
      doc.go [4]
      fixture_test.go [141]
      interfaces_test.go [71]
      main_test.go [196]
      memory_repository_test.go [65]
      service_doubles_test.go [60]
      storage_composition_test.go [36]
      testdata/
        contracts/ [80 unchanged golden files]
      websocket_characterization_test.go [81]
    logging/
      log.go [10]
    messaging/
      backoff_test.go [18]
      backoff.go [22]
      dedup.go [45]
      doc.go [5]
      outbox.go [153]
      receive.go [49]
      send.go [128]
      sequence.go [11]
      service.go [61]
      typing.go [73]
    netinfo/
      adapters.go [40]
      doc.go [4]
      local.go [27]
      remote.go [19]
      resolve.go [107]
      self.go [24]
      watcher.go [43]
    protocol/
      doc.go [4]
      packets.go [49]
      presence.go [20]
      tcp.go [27]
    storage/
      create.go [28]
      doc.go [7]
      history.go [160]
      load.go [43]
      messages.go [90]
      peers.go [100]
      persistence.go [114]
      profile.go [45]
      sequence.go [32]
      store.go [46]
    transport/
      admission.go [35]
      connection.go [22]
      dispatcher.go [61]
      doc.go [8]
      heartbeat.go [89]
      listener.go [52]
      pool.go [185]
      probe.go [58]
      prober.go [13]
      receipt.go [60]
      receive.go [144]
      resolve.go [57]
      send.go [140]
      service.go [47]
      telemetry.go [4]
      typing.go [61]
    wshub/
      client.go [65]
      create.go [23]
      doc.go [5]
      frames.go [81]
      hub.go [82]
      stomp.go [76]
      upgrade.go [60]
```

The parent path is included on each row so similarly named files are unambiguous.

MEASURED function-size exceptions to the approximate 40-line target (source lines, not cyclomatic complexity):

| File | Function | Lines |
| --- | --- | ---: |
| backend-go/internal/transport/receive.go | HandleIncomingConnection | 127 |
| backend-go/internal/diagnostics/collector.go | Collect | 121 |
| backend-go/internal/discovery/receive.go | HandleIncomingPacket | 121 |
| backend-go/internal/netinfo/resolve.go | ResolveLocalIPv4 | 96 |
| backend-go/internal/messaging/send.go | SendDirect | 87 |
| backend-go/internal/discovery/sweep.go | run | 86 |
| backend-go/internal/transport/send.go | AttemptDirectSendObserved | 82 |
| backend-go/internal/messaging/outbox.go | ProcessOutbox | 81 |
| backend-go/internal/discovery/lifecycle.go | Start | 69 |
| backend-go/internal/wshub/stomp.go | ReadPump | 68 |
| backend-go/internal/transport/heartbeat.go | CheckHeartbeats | 63 |
| backend-go/internal/discovery/broadcast.go | run | 58 |
| backend-go/internal/wshub/frames.go | ReadFrame | 54 |
| backend-go/internal/transport/typing.go | SendTypingDirect | 51 |
| backend-go/internal/wshub/hub.go | Run | 50 |
| backend-go/internal/storage/persistence.go | FlushAtomic | 49 |
| backend-go/internal/wshub/upgrade.go | HandleWebSocket | 48 |
| backend-go/internal/transport/receipt.go | SendReadReceipt | 47 |
| backend-go/internal/transport/probe.go | ProbeTCP | 46 |
| backend-go/internal/storage/messages.go | AddMessage | 41 |

These legacy transactions, parsing loops and literal snapshot assembly remain longer to retain ordered ACK/storage/network/lock behavior in reviewable units. New facade/HTTP/command functions stay short. No linter complexity result is claimed; neither supported linter is installed on this host.
