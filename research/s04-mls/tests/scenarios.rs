use lymora_mls_feasibility::{Client, Received};
use openmls::prelude::*;
use openmls_traits::OpenMlsProvider;
use std::time::Instant;
use tls_codec::{DeserializeBytes, Serialize as _};

fn pair() -> (Client, Client) {
    let mut a = Client::new(b"alice-disposable").unwrap();
    let mut b = Client::new(b"bob-disposable").unwrap();
    a.create().unwrap();
    let (_, welcome) = a.add(&b.key_package().unwrap()).unwrap();
    b.join(&welcome).unwrap();
    same_epoch(&a, &b);
    (a, b)
}

fn trio() -> (Client, Client, Client) {
    let (mut a, mut b) = pair();
    let mut c = Client::new(b"charlie-disposable").unwrap();
    let (commit, welcome) = a.add(&c.key_package().unwrap()).unwrap();
    b.receive(&commit, None).unwrap();
    c.join(&welcome).unwrap();
    same_epoch(&a, &b);
    same_epoch(&a, &c);
    (a, b, c)
}

fn same_epoch(a: &Client, b: &Client) {
    assert!(a.epoch().unwrap() == b.epoch().unwrap());
    let exported = |c: &Client| {
        c.group
            .as_ref()
            .unwrap()
            .export_secret(c.provider.crypto(), "s04-equality-only", b"", 32)
            .unwrap()
    };
    assert!(exported(a) == exported(b), "epoch exporter mismatch");
}

fn application(client: &mut Client, wire: &[u8], expected: &[u8]) {
    match client.receive(wire, Some(b"fixture-context")).unwrap() {
        Received::Application(bytes) => assert!(bytes == expected, "wrong plaintext"),
        _ => panic!("expected application"),
    }
}

#[test]
fn create_add_rotate_remove_and_fresh_rejoin() {
    let (mut a, mut b, mut c) = trio();
    assert_eq!(a.members().unwrap(), 3);
    let before = a.epoch().unwrap();
    let update = a.rotate().unwrap();
    b.receive(&update, None).unwrap();
    c.receive(&update, None).unwrap();
    assert_eq!(a.epoch().unwrap(), before + 1);
    same_epoch(&a, &b);
    let remove = a.remove(1).unwrap();
    b.receive(&remove, None).unwrap();
    c.receive(&remove, None).unwrap();
    assert!(!b.group.as_ref().unwrap().is_active());
    assert_eq!(a.members().unwrap(), 2);
    let secret = a.send(b"after removal", b"fixture-context").unwrap();
    application(&mut c, &secret, b"after removal");
    assert!(b.receive(&secret, None).is_err());
    assert!(b.send(b"removed sender", b"").is_err());
    // A fresh fixture models new join material; old local history is not exported.
    let mut rejoin = Client::new(b"bob-disposable").unwrap();
    let (commit, welcome) = a.add(&rejoin.key_package().unwrap()).unwrap();
    c.receive(&commit, None).unwrap();
    rejoin.join(&welcome).unwrap();
    same_epoch(&a, &rejoin);
    assert!(
        rejoin.receive(&secret, None).is_err(),
        "fresh join must not decrypt past epoch"
    );
    let current = a.send(b"after rejoin", b"fixture-context").unwrap();
    application(&mut rejoin, &current, b"after rejoin");
}

#[test]
fn offline_member_catches_up_multiple_commits_in_order() {
    let (mut a, mut b, mut c) = trio();
    let mut backlog = Vec::new();
    for _ in 0..5 {
        let wire = a.rotate().unwrap();
        b.receive(&wire, None).unwrap();
        backlog.push(wire);
    }
    let latest = a
        .send(b"after five missed updates", b"fixture-context")
        .unwrap();
    assert!(
        c.receive(&latest, None).is_err(),
        "future message requires missing commits"
    );
    assert!(
        c.receive(&backlog[4], None).is_err(),
        "cannot skip predecessors"
    );
    for wire in &backlog {
        c.receive(wire, None).unwrap();
    }
    same_epoch(&a, &c);
    application(&mut c, &latest, b"after five missed updates");
    assert!(
        c.receive(&backlog[0], None).is_err(),
        "duplicate old commit rejected"
    );
}

#[test]
fn bounded_reordering_and_duplicate_application_rejection() {
    let (mut a, mut b) = pair();
    let first = a.send(b"first", b"fixture-context").unwrap();
    let second = a.send(b"second", b"fixture-context").unwrap();
    application(&mut b, &second, b"second");
    application(&mut b, &first, b"first");
    assert!(
        b.receive(&first, None).is_err(),
        "consumed generation replayed"
    );
    let fresh = a.send(b"still usable", b"fixture-context").unwrap();
    application(&mut b, &fresh, b"still usable");
}

#[test]
fn old_epoch_messages_rejected_after_transition() {
    let (mut a, mut b) = pair();
    let delayed = a.send(b"old epoch", b"fixture-context").unwrap();
    let commit = a.rotate().unwrap();
    b.receive(&commit, None).unwrap();
    assert!(b.receive(&delayed, None).is_err());
    let latest = a.send(b"new epoch", b"fixture-context").unwrap();
    application(&mut b, &latest, b"new epoch");
}

#[test]
fn concurrent_membership_commits_fork_without_application_sequencer() {
    let (mut a, mut b, mut c) = trio();
    // Two authorized MLS members independently remove different peers at epoch N.
    let owner_branch = a.remove(2).unwrap();
    let other_branch = b.remove(0).unwrap();
    assert!(a.receive(&other_branch, None).is_err());
    assert!(b.receive(&owner_branch, None).is_err());
    c.receive(&other_branch, None).unwrap();
    assert!(c.receive(&owner_branch, None).is_err());
    // This expected limitation proves MLS alone is not Lymora's owner-role policy.
    assert!(!c
        .group
        .as_ref()
        .unwrap()
        .members()
        .any(|m| m.index == LeafNodeIndex::new(0)));
}

#[test]
fn tampered_wire_and_group_confusion_refused() {
    let (mut a, mut b) = pair();
    let mut wire = a.send(b"integrity", b"fixture-context").unwrap();
    let end = wire.len() - 1;
    wire[end] ^= 1;
    assert!(b.receive(&wire, None).is_err());
    let mut stranger = Client::new(b"stranger").unwrap();
    stranger.create().unwrap();
    assert!(stranger.receive(&wire, None).is_err());
    let valid = a
        .send(b"recovery after tampering", b"fixture-context")
        .unwrap();
    application(&mut b, &valid, b"recovery after tampering");
}

#[test]
fn key_package_validation_and_one_time_welcome() {
    let mut a = Client::new(b"alice").unwrap();
    let b = Client::new(b"bob").unwrap();
    a.create().unwrap();
    let mut package = b.key_package().unwrap();
    let last = package.len() - 1;
    package[last] ^= 1;
    assert!(a.add(&package).is_err());
    let package = b.key_package().unwrap();
    let (_, welcome) = a.add(&package).unwrap();
    let b_snapshot = b.snapshot().unwrap();
    let mut b1 = Client::restore(&b_snapshot).unwrap();
    b1.join(&welcome).unwrap();
    // Even with the application-level already-joined guard removed, consumed KP storage prevents reuse.
    b1.group = None;
    assert!(b1.join(&welcome).is_err(), "consumed welcome key reused");
}

#[test]
fn protected_restart_preserves_key_progress_and_replay_memory() {
    let (mut a, mut b) = pair();
    let message = a.send(b"before restart", b"fixture-context").unwrap();
    application(&mut b, &message, b"before restart");
    let protected_a = a.protected_snapshot().unwrap();
    let protected_b = b.protected_snapshot().unwrap();
    let mut a = Client::restore_protected(&protected_a).unwrap();
    let mut b = Client::restore_protected(&protected_b).unwrap();
    same_epoch(&a, &b);
    assert!(b.receive(&message, None).is_err());
    let message = a.send(b"after restart", b"fixture-context").unwrap();
    application(&mut b, &message, b"after restart");
    let commit = a.rotate().unwrap();
    b.receive(&commit, None).unwrap();
    same_epoch(&a, &b);
}

#[test]
fn protected_snapshots_detect_tampering_and_future_format() {
    let (a, _) = pair();
    let mut protected = a.protected_snapshot().unwrap();
    protected[0] ^= 1;
    assert!(Client::restore_protected(&protected).is_err());
    assert!(Client::restore(b"{malformed").is_err());
    let mut json: serde_json::Value = serde_json::from_slice(&a.snapshot().unwrap()).unwrap();
    json["version"] = 999.into();
    assert!(Client::restore(&serde_json::to_vec(&json).unwrap()).is_err());
}

#[test]
fn rollback_of_valid_protected_snapshot_is_not_detected() {
    let (mut a, mut b) = pair();
    let old = b.protected_snapshot().unwrap();
    let message = a
        .send(b"replay after full snapshot rollback", b"fixture-context")
        .unwrap();
    application(&mut b, &message, b"replay after full snapshot rollback");
    let mut restored_old = Client::restore_protected(&old).unwrap();
    application(
        &mut restored_old,
        &message,
        b"replay after full snapshot rollback",
    );
    // Expected risk, not a protection claim: DPAPI does not supply monotonic state.
}

#[test]
fn measure_three_member_operations_without_network_service() {
    let start = Instant::now();
    let (mut a, mut b, mut c) = trio();
    let setup = start.elapsed();
    let payload = vec![b'x'; 1024];
    let start = Instant::now();
    let mut ciphertext_bytes = 0;
    for _ in 0..100 {
        let wire = a.send(&payload, b"fixture-context").unwrap();
        ciphertext_bytes = wire.len();
        application(&mut b, &wire, &payload);
        application(&mut c, &wire, &payload);
    }
    let messaging = start.elapsed();
    let start = Instant::now();
    let protected = a.protected_snapshot().unwrap();
    let sealing = start.elapsed();
    let start = Instant::now();
    Client::restore_protected(&protected).unwrap();
    println!("MEASURE setup_us={} send_plus_two_receives_us={} ciphertext_bytes={} protected_snapshot_bytes={} seal_us={} restore_us={}", setup.as_micros(), messaging.as_micros() / 100, ciphertext_bytes, protected.len(), sealing.as_micros(), start.elapsed().as_micros());
}

#[test]
fn official_mlswg_public_key_package_vector_validates() {
    let fixture: serde_json::Value =
        serde_json::from_str(include_str!("fixtures/official-key-package.json")).unwrap();
    let encoded = fixture["vectors"][0]["key_package"].as_str().unwrap();
    let bytes: Vec<u8> = (0..encoded.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&encoded[i..i + 2], 16).unwrap())
        .collect();
    let provider = openmls_rust_crypto::OpenMlsRustCrypto::default();
    let MlsMessageBodyIn::KeyPackage(package) = MlsMessageIn::tls_deserialize_exact_bytes(&bytes)
        .unwrap()
        .extract()
    else {
        panic!("expected official KeyPackage");
    };
    let package = package
        .validate(provider.crypto(), ProtocolVersion::Mls10)
        .unwrap();
    assert_eq!(
        package.ciphersuite(),
        Ciphersuite::MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519
    );
    assert!(!package.tls_serialize_detached().unwrap().is_empty());
}

#[test]
fn valid_mls_basic_credential_does_not_prove_lymora_pairing() {
    let mut owner = Client::new(b"owner").unwrap();
    let unpaired = Client::new(b"self-asserted identity").unwrap();
    owner.create().unwrap();
    // Expected application-policy gap: MLS validates this KP cryptographically,
    // but cannot know about Lymora's consent or pinned device keys by itself.
    owner.add(&unpaired.key_package().unwrap()).unwrap();
    assert_eq!(owner.members().unwrap(), 2);
}

#[test]
fn missing_predecessor_cannot_be_reconstructed_from_latest_commit() {
    let (mut a, mut b) = pair();
    let _lost = a.rotate().unwrap();
    let latest = a.rotate().unwrap();
    let before = b.epoch().unwrap();
    assert!(b.receive(&latest, None).is_err());
    assert_eq!(b.epoch().unwrap(), before);
    assert!(b
        .receive(
            &a.send(b"missing update", b"fixture-context").unwrap(),
            None
        )
        .is_err());
    // The application needs a retained authenticated commit chain, or an
    // explicitly approved fresh rejoin; no cloud or silent reset is supplied.
}

#[test]
fn excessive_forward_generation_rejected_without_consuming_first_message() {
    let (mut a, mut b) = pair();
    let first = a.send(b"generation zero", b"fixture-context").unwrap();
    let mut far = Vec::new();
    for _ in 0..1001 {
        far = a
            .send(b"beyond configured default gap", b"fixture-context")
            .unwrap();
    }
    assert!(b.receive(&far, None).is_err());
    application(&mut b, &first, b"generation zero");
}

#[test]
fn measure_current_lymora_group_sizes() {
    for size in [2, 8, 32] {
        let mut owner = Client::new(b"owner").unwrap();
        owner.create().unwrap();
        let mut peers: Vec<Client> = Vec::new();
        let start = Instant::now();
        for member in 1..size {
            let mut peer = Client::new(format!("synthetic-{member}").as_bytes()).unwrap();
            let (commit, welcome) = owner.add(&peer.key_package().unwrap()).unwrap();
            for existing in &mut peers {
                existing.receive(&commit, None).unwrap();
            }
            peer.join(&welcome).unwrap();
            peers.push(peer);
        }
        let setup = start.elapsed();
        let start = Instant::now();
        let commit = owner.rotate().unwrap();
        let rotate = start.elapsed();
        for peer in &mut peers {
            peer.receive(&commit, None).unwrap();
        }
        let payload = vec![b'x'; 1024];
        let start = Instant::now();
        for _ in 0..10 {
            let wire = owner.send(&payload, b"fixture-context").unwrap();
            for peer in &mut peers {
                application(peer, &wire, &payload);
            }
        }
        let messaging = start.elapsed();
        println!("SCALE members={size} sequential_setup_us={} owner_rotate_us={} send_plus_all_receives_us={} snapshot_bytes={}", setup.as_micros(), rotate.as_micros(), messaging.as_micros()/10, owner.protected_snapshot().unwrap().len());
    }
}
