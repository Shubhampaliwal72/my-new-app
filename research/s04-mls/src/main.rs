//! JSON-lines test helper, owned by the isolated Go harness. No socket/HTTP/IPC server.
use lymora_mls_feasibility::{Client, Received, Result};
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    fs,
    io::{self, BufRead, Write},
    path::PathBuf,
};

fn name(request: &Value, key: &str) -> Result<String> {
    let value = request[key].as_str().ok_or("missing name")?;
    if value.is_empty()
        || value.len() > 32
        || !value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
    {
        return Err("invalid fixture name".into());
    }
    Ok(value.into())
}

fn execute(
    request: &Value,
    clients: &mut HashMap<String, Client>,
    root: &std::path::Path,
) -> Result<Value> {
    let id = name(request, "id")?;
    let action = request["action"].as_str().ok_or("missing action")?;
    if action == "new" {
        if clients.contains_key(&id) {
            return Err("fixture exists".into());
        }
        clients.insert(id.clone(), Client::new(id.as_bytes())?);
        return Ok(json!({"created": true}));
    }
    if action == "load" {
        if clients.contains_key(&id) {
            return Err("fixture exists".into());
        }
        let slot = name(request, "slot")?;
        let bytes =
            fs::read(root.join(format!("{slot}.sealed"))).map_err(|_| "read fixture snapshot")?;
        let client = Client::restore_protected(&bytes)?;
        clients.insert(id, client);
        return Ok(json!({"loaded": true}));
    }
    let client = clients.get_mut(&id).ok_or("unknown fixture")?;
    let wire = || {
        serde_json::from_value::<Vec<u8>>(request["wire"].clone())
            .map_err(|_| "invalid wire".to_string())
    };
    match action {
        "create" => {
            client.create()?;
            Ok(json!({"created": true}))
        }
        "key-package" => Ok(json!({"wire": client.key_package()?})),
        "public-key" => Ok(json!({"publicKey": client.signer.to_public_vec()})),
        "add" => {
            let (commit, welcome) = client.add(&wire()?)?;
            Ok(json!({"commit": commit, "welcome": welcome}))
        }
        "join" => {
            client.join(&wire()?)?;
            Ok(json!({"joined": true}))
        }
        "send" => Ok(
            json!({"wire": client.send(request["text"].as_str().ok_or("missing text")?.as_bytes(), b"s04-fixture-only")?}),
        ),
        "receive" => match client.receive(&wire()?, None)? {
            Received::Application(text) => Ok(
                json!({"kind": "application", "text": String::from_utf8(text).map_err(|_| "not utf8")?}),
            ),
            Received::Commit => Ok(json!({"kind": "commit"})),
        },
        "rotate" => Ok(json!({"wire": client.rotate()?})),
        "remove" => Ok(
            json!({"wire": client.remove(request["index"].as_u64().ok_or("missing index")?.try_into().map_err(|_| "index too large")?)?}),
        ),
        "status" => Ok(json!({"epoch": client.epoch()?, "members": client.members()?})),
        "save" => {
            let slot = name(request, "slot")?;
            let protected = client.protected_snapshot()?;
            // New fixture only: never overwrite a prior snapshot, including a failed load.
            let mut file = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(root.join(format!("{slot}.sealed")))
                .map_err(|_| "create fixture snapshot")?;
            file.write_all(&protected)
                .and_then(|_| file.sync_all())
                .map_err(|_| "persist fixture snapshot")?;
            Ok(json!({"saved": true, "bytes": protected.len()}))
        }
        _ => Err("unsupported fixture command".into()),
    }
}

fn main() -> Result<()> {
    let root = PathBuf::from(std::env::args().nth(1).ok_or("disposable root required")?);
    let root = fs::canonicalize(root).map_err(|_| "fixture directory absent")?;
    if fs::read(root.join("S04-DISPOSABLE-ONLY")).map_err(|_| "fixture marker absent")?
        != b"synthetic MLS fixtures only\n"
    {
        return Err("invalid fixture marker".into());
    }
    let mut clients = HashMap::new();
    for line in io::stdin().lock().lines() {
        let line = line.map_err(|_| "fixture stdin")?;
        let result = if line.len() > 2 * 1024 * 1024 {
            Err("fixture request too large".into())
        } else {
            serde_json::from_str::<Value>(&line)
                .map_err(|_| "invalid fixture request".into())
                .and_then(|request| execute(&request, &mut clients, &root))
        };
        let response = match result {
            Ok(data) => json!({"ok": true, "data": data}),
            Err(error) => json!({"ok": false, "error": error}),
        };
        println!("{response}");
        io::stdout().flush().map_err(|_| "fixture stdout")?;
    }
    Ok(())
}
