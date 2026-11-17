//! Disposable MLS qualification only; never linked into the application.
//! OpenMLS implements all MLS cryptography. This wrapper has no network service.
use openmls::prelude::*;
use openmls_basic_credential::SignatureKeyPair;
use openmls_rust_crypto::OpenMlsRustCrypto;
use openmls_traits::OpenMlsProvider;
use serde::Deserialize;
use tls_codec::{DeserializeBytes, Serialize as _};
use zeroize::Zeroize;

pub type Result<T> = std::result::Result<T, String>;
const SUITE: Ciphersuite = Ciphersuite::MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519;

fn checked<T, E: std::fmt::Debug>(result: std::result::Result<T, E>, stage: &str) -> Result<T> {
    // Do not serialize provider errors or private state through helper stdout.
    result.map_err(|_| stage.to_owned())
}

pub struct Client {
    pub provider: OpenMlsRustCrypto,
    pub signer: SignatureKeyPair,
    pub credential: CredentialWithKey,
    pub group: Option<MlsGroup>,
}

#[derive(serde::Serialize, Deserialize)]
struct Snapshot {
    version: u32,
    signer: SignatureKeyPair,
    credential: CredentialWithKey,
    group_id: Option<GroupId>,
    values: Vec<(Vec<u8>, Vec<u8>)>,
}

pub enum Received {
    Application(Vec<u8>),
    Commit,
}

impl Client {
    pub fn new(identity: &[u8]) -> Result<Self> {
        let provider = OpenMlsRustCrypto::default();
        let signer = checked(SignatureKeyPair::new(SUITE.signature_algorithm()), "signer")?;
        let credential = CredentialWithKey {
            credential: BasicCredential::new(identity.to_vec()).into(),
            signature_key: signer.to_public_vec().into(),
        };
        Ok(Self {
            provider,
            signer,
            credential,
            group: None,
        })
    }

    pub fn create(&mut self) -> Result<()> {
        if self.group.is_some() {
            return Err("already joined".into());
        }
        let config = MlsGroupCreateConfig::builder()
            .ciphersuite(SUITE)
            .use_ratchet_tree_extension(true)
            .wire_format_policy(PURE_CIPHERTEXT_WIRE_FORMAT_POLICY)
            .build();
        self.group = Some(checked(
            MlsGroup::new(
                &self.provider,
                &self.signer,
                &config,
                self.credential.clone(),
            ),
            "create",
        )?);
        Ok(())
    }

    pub fn key_package(&self) -> Result<Vec<u8>> {
        let package = checked(
            KeyPackage::builder().build(
                SUITE,
                &self.provider,
                &self.signer,
                self.credential.clone(),
            ),
            "key package",
        )?;
        checked(
            package.key_package().tls_serialize_detached(),
            "encode key package",
        )
    }

    pub fn add(&mut self, bytes: &[u8]) -> Result<(Vec<u8>, Vec<u8>)> {
        let incoming = checked(
            KeyPackageIn::tls_deserialize_exact_bytes(bytes),
            "decode key package",
        )?;
        let kp = checked(
            incoming.validate(self.provider.crypto(), ProtocolVersion::Mls10),
            "validate key package",
        )?;
        let group = self.group.as_mut().ok_or("no group")?;
        let (commit, welcome, _) = checked(
            group.add_members(&self.provider, &self.signer, &[kp]),
            "add",
        )?;
        let commit_bytes = checked(commit.tls_serialize_detached(), "encode commit")?;
        let welcome_bytes = checked(welcome.tls_serialize_detached(), "encode welcome")?;
        checked(group.merge_pending_commit(&self.provider), "merge add")?;
        Ok((commit_bytes, welcome_bytes))
    }

    pub fn join(&mut self, bytes: &[u8]) -> Result<()> {
        if self.group.is_some() {
            return Err("already joined".into());
        }
        let message = checked(
            MlsMessageIn::tls_deserialize_exact_bytes(bytes),
            "decode welcome",
        )?;
        let MlsMessageBodyIn::Welcome(welcome) = message.extract() else {
            return Err("not welcome".into());
        };
        let config = MlsGroupJoinConfig::builder()
            .wire_format_policy(PURE_CIPHERTEXT_WIRE_FORMAT_POLICY)
            .build();
        let staged = checked(
            StagedWelcome::new_from_welcome(&self.provider, &config, welcome, None),
            "stage welcome",
        )?;
        self.group = Some(checked(staged.into_group(&self.provider), "join")?);
        Ok(())
    }

    pub fn send(&mut self, text: &[u8], aad: &[u8]) -> Result<Vec<u8>> {
        let group = self.group.as_mut().ok_or("no group")?;
        group.set_aad(aad.to_vec());
        let message = checked(
            group.create_message(&self.provider, &self.signer, text),
            "send",
        )?;
        checked(message.tls_serialize_detached(), "encode application")
    }

    pub fn receive(&mut self, bytes: &[u8], expected_aad: Option<&[u8]>) -> Result<Received> {
        let message = checked(
            MlsMessageIn::tls_deserialize_exact_bytes(bytes),
            "decode message",
        )?;
        let protocol = checked(message.try_into_protocol_message(), "not protocol message")?;
        let group = self.group.as_mut().ok_or("no group")?;
        let processed = checked(
            group.process_message(&self.provider, protocol),
            "process message",
        )?;
        if let Some(expected) = expected_aad {
            if processed.aad() != expected {
                return Err("application context mismatch".into());
            }
        }
        match processed.into_content() {
            ProcessedMessageContent::ApplicationMessage(application) => {
                Ok(Received::Application(application.into_bytes()))
            }
            ProcessedMessageContent::StagedCommitMessage(commit) => {
                checked(
                    group.merge_staged_commit(&self.provider, *commit),
                    "merge received commit",
                )?;
                Ok(Received::Commit)
            }
            _ => Err("unexpected proposal".into()),
        }
    }

    pub fn rotate(&mut self) -> Result<Vec<u8>> {
        let group = self.group.as_mut().ok_or("no group")?;
        let commit = checked(
            group.self_update(&self.provider, &self.signer, LeafNodeParameters::default()),
            "rotate",
        )?
        .into_commit();
        let bytes = checked(commit.tls_serialize_detached(), "encode rotate")?;
        checked(group.merge_pending_commit(&self.provider), "merge rotate")?;
        Ok(bytes)
    }

    pub fn remove(&mut self, index: u32) -> Result<Vec<u8>> {
        let group = self.group.as_mut().ok_or("no group")?;
        let (commit, _, _) = checked(
            group.remove_members(&self.provider, &self.signer, &[LeafNodeIndex::new(index)]),
            "remove",
        )?;
        let bytes = checked(commit.tls_serialize_detached(), "encode remove")?;
        checked(group.merge_pending_commit(&self.provider), "merge remove")?;
        Ok(bytes)
    }

    pub fn epoch(&self) -> Result<u64> {
        Ok(self.group.as_ref().ok_or("no group")?.epoch().as_u64())
    }
    pub fn members(&self) -> Result<usize> {
        Ok(self.group.as_ref().ok_or("no group")?.members().count())
    }

    pub fn snapshot(&self) -> Result<Vec<u8>> {
        let values = self
            .provider
            .storage()
            .values
            .read()
            .map_err(|_| "storage lock")?
            .iter()
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect();
        // Signer is deliberately serialized only into a protected fixture snapshot.
        let signer = checked(
            serde_json::from_value(checked(serde_json::to_value(&self.signer), "signer save")?),
            "signer copy",
        )?;
        let snapshot = Snapshot {
            version: 1,
            signer,
            credential: self.credential.clone(),
            group_id: self.group.as_ref().map(|g| g.group_id().clone()),
            values,
        };
        checked(serde_json::to_vec(&snapshot), "snapshot")
    }

    pub fn restore(bytes: &[u8]) -> Result<Self> {
        let snapshot: Snapshot = checked(serde_json::from_slice(bytes), "decode snapshot")?;
        if snapshot.version != 1 {
            return Err("unsupported snapshot".into());
        }
        if snapshot.credential.signature_key.as_slice() != snapshot.signer.to_public_vec() {
            return Err("signer mismatch".into());
        }
        let provider = OpenMlsRustCrypto::default();
        provider
            .storage()
            .values
            .write()
            .map_err(|_| "storage lock")?
            .extend(snapshot.values);
        let group = match snapshot.group_id {
            Some(id) => Some(
                checked(MlsGroup::load(provider.storage(), &id), "load group")?
                    .ok_or("missing group state")?,
            ),
            None => None,
        };
        Ok(Self {
            provider,
            signer: snapshot.signer,
            credential: snapshot.credential,
            group,
        })
    }

    pub fn protected_snapshot(&self) -> Result<Vec<u8>> {
        let mut plain = self.snapshot()?;
        let protected = protect(&plain, false);
        plain.zeroize();
        protected
    }

    pub fn restore_protected(bytes: &[u8]) -> Result<Self> {
        let mut plain = protect(bytes, true)?;
        let result = Self::restore(&plain);
        plain.zeroize();
        result
    }
}

#[cfg(windows)]
fn protect(input: &[u8], decrypt: bool) -> Result<Vec<u8>> {
    use std::{ffi::c_void, ptr};
    #[repr(C)]
    struct Blob {
        len: u32,
        data: *mut u8,
    }
    #[link(name = "crypt32")]
    unsafe extern "system" {
        fn CryptProtectData(
            input: *const Blob,
            description: *const u16,
            entropy: *const Blob,
            reserved: *mut c_void,
            prompt: *mut c_void,
            flags: u32,
            output: *mut Blob,
        ) -> i32;
        fn CryptUnprotectData(
            input: *const Blob,
            description: *mut *mut u16,
            entropy: *const Blob,
            reserved: *mut c_void,
            prompt: *mut c_void,
            flags: u32,
            output: *mut Blob,
        ) -> i32;
    }
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn LocalFree(memory: *mut c_void) -> *mut c_void;
    }
    let input = Blob {
        len: input.len().try_into().map_err(|_| "snapshot too large")?,
        data: input.as_ptr() as *mut u8,
    };
    let mut output = Blob {
        len: 0,
        data: ptr::null_mut(),
    };
    // DPAPI current-user protection, no UI, no machine-wide scope. Fixture bytes only.
    let ok = unsafe {
        if decrypt {
            CryptUnprotectData(
                &input,
                ptr::null_mut(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                1,
                &mut output,
            )
        } else {
            CryptProtectData(
                &input,
                ptr::null(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                1,
                &mut output,
            )
        }
    };
    if ok == 0 {
        return Err("OS snapshot protection failed".into());
    }
    let result = unsafe { std::slice::from_raw_parts(output.data, output.len as usize).to_vec() };
    unsafe {
        std::slice::from_raw_parts_mut(output.data, output.len as usize).zeroize();
        LocalFree(output.data.cast());
    }
    Ok(result)
}

#[cfg(not(windows))]
fn protect(_: &[u8], _: bool) -> Result<Vec<u8>> {
    Err("Windows DPAPI required for this fixture".into())
}
