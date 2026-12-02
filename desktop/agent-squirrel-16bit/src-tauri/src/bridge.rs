use crate::model::{Event, Model, Saved};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tiny_http::{Response, Server};

pub struct Shared {
    pub saved: Saved,
    pub model: Model,
    pub dir: PathBuf,
    pub error: Option<String>,
}

#[derive(Deserialize, Serialize)]
struct BridgeInfo {
    port: u16,
    token: String,
}

pub fn data_dir() -> Result<PathBuf, String> {
    Ok(dirs::home_dir()
        .ok_or("Cannot find home directory")?
        .join(".agent-squirrel-16bit-desktop"))
}

fn private_dir(path: &Path) -> Result<(), String> {
    fs::create_dir_all(path).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o700)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn write_json(path: &Path, value: &impl Serialize) -> Result<(), String> {
    let parent = path.parent().ok_or("Invalid data path")?;
    let mut temp = tempfile::NamedTempFile::new_in(parent).map_err(|e| e.to_string())?;
    serde_json::to_writer(&mut temp, value).map_err(|e| e.to_string())?;
    temp.flush().map_err(|e| e.to_string())?;
    temp.persist(path).map_err(|e| e.to_string())?;
    Ok(())
}

impl Shared {
    pub fn load() -> Result<Self, String> {
        let dir = data_dir()?;
        private_dir(&dir)?;
        let saved = match File::open(dir.join("settings.json")) {
            Ok(file) => serde_json::from_reader::<_, Saved>(file)
                .map_err(|e| format!("Invalid saved settings: {e}"))?,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Saved::default(),
            Err(error) => return Err(format!("Cannot read settings: {error}")),
        };
        saved.settings.validate()?;
        Ok(Self {
            saved,
            model: Model::default(),
            dir,
            error: None,
        })
    }
    pub fn save(&self) -> Result<(), String> {
        write_json(&self.dir.join("settings.json"), &self.saved)
    }
}

fn secret() -> String {
    let mut bytes = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

pub fn start(shared: Arc<Mutex<Shared>>) -> Result<(), String> {
    let server = Server::http("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = server
        .server_addr()
        .to_ip()
        .ok_or("Missing bridge address")?
        .port();
    let token = secret();
    let dir = shared
        .lock()
        .map_err(|_| "Desktop state unavailable")?
        .dir
        .clone();
    write_json(
        &dir.join("bridge.json"),
        &BridgeInfo {
            port,
            token: token.clone(),
        },
    )?;
    std::thread::spawn(move || {
        for mut request in server.incoming_requests() {
            let authorized = request.method() == &tiny_http::Method::Post
                && request.url() == "/event"
                && request
                    .headers()
                    .iter()
                    .any(|h| h.field.equiv("X-Squirrel-Token") && h.value.as_str() == token)
                && !request.headers().iter().any(|h| h.field.equiv("Origin"));
            if !authorized {
                let _ = request.respond(Response::empty(403));
                continue;
            }
            if request.body_length().is_none_or(|n| n > 4096) {
                let _ = request.respond(Response::empty(413));
                continue;
            }
            let mut body = Vec::new();
            let valid = request
                .as_reader()
                .take(4097)
                .read_to_end(&mut body)
                .is_ok()
                && body.len() <= 4096;
            let event = if valid {
                serde_json::from_slice::<Event>(&body).ok()
            } else {
                None
            };
            if let Some(event) = event.filter(|e| e.validate().is_ok()) {
                let result = shared
                    .lock()
                    .map_err(|_| "Desktop state unavailable".to_string())
                    .and_then(|mut data| {
                        if data.model.observe(event) {
                            data.saved.acorns = data
                                .saved
                                .acorns
                                .checked_add(1)
                                .ok_or("Acorn count overflow")?;
                            if let Err(error) = data.save() {
                                data.saved.acorns -= 1;
                                data.error = Some(format!("Could not save acorns: {error}"));
                                return Err(error);
                            }
                        }
                        Ok(())
                    });
                let _ = request.respond(Response::empty(if result.is_ok() { 204 } else { 500 }));
            } else {
                let _ = request.respond(Response::empty(400));
            }
        }
    });
    Ok(())
}

pub fn hook(event_name: &str) -> Result<(), String> {
    let mut input = Vec::new();
    std::io::stdin()
        .take(1_048_577)
        .read_to_end(&mut input)
        .map_err(|e| e.to_string())?;
    if input.len() > 1_048_576 {
        return Err("Hook input is too large".into());
    }
    let payload: serde_json::Value = serde_json::from_slice(&input).map_err(|e| e.to_string())?;
    let session = payload
        .get("sessionId")
        .and_then(|v| v.as_str())
        .ok_or("Hook has no session ID")?;
    let agent = payload.get("agentId").and_then(|v| v.as_str());
    let kind = match event_name {
        "userPromptSubmitted" if agent.is_none() => "start",
        "preToolUse" => "tool_start",
        "postToolUse" | "postToolUseFailure" => "tool_end",
        "agentStop" if agent.is_none() => "stop",
        "errorOccurred" if agent.is_none() => "failure",
        "sessionEnd" => "end",
        "subagentStart" => "subagent_start",
        "subagentStop" => "subagent_end",
        _ => return Ok(()),
    };
    let info: BridgeInfo = match File::open(data_dir()?.join("bridge.json")) {
        Ok(file) => serde_json::from_reader(file).map_err(|e| e.to_string())?,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(e.to_string()),
    };
    let timestamp = payload
        .get("timestamp")
        .and_then(|v| v.as_u64())
        .unwrap_or_else(|| {
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64
        });
    let event = serde_json::json!({ "source": "copilot", "session": session, "kind": kind,
        "id": secret(), "timestamp": timestamp,
        "tool": payload.get("toolName").and_then(|v| v.as_str()).unwrap_or("") });
    let body = serde_json::to_vec(&event).map_err(|e| e.to_string())?;
    let address = SocketAddr::from(([127, 0, 0, 1], info.port));
    let mut stream = match TcpStream::connect_timeout(&address, Duration::from_millis(200)) {
        Ok(stream) => stream,
        Err(e) if e.kind() == std::io::ErrorKind::ConnectionRefused => return Ok(()),
        Err(e) => return Err(format!("Cannot reach desktop bridge: {e}")),
    };
    stream
        .set_write_timeout(Some(Duration::from_millis(200)))
        .map_err(|e| e.to_string())?;
    write!(stream, "POST /event HTTP/1.1\r\nHost: localhost\r\nX-Squirrel-Token: {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", info.token, body.len()).map_err(|e| e.to_string())?;
    stream.write_all(&body).map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request(port: u16, token: &str, body: &str, origin: bool) -> String {
        let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(2)))
            .unwrap();
        write!(stream, "POST /event HTTP/1.1\r\nHost: localhost\r\nX-Squirrel-Token: {token}\r\n{}Content-Length: {}\r\nConnection: close\r\n\r\n{body}",
            if origin { "Origin: https://example.com\r\n" } else { "" }, body.len()).unwrap();
        let mut response = String::new();
        stream.read_to_string(&mut response).unwrap();
        response
    }

    #[test]
    fn bridge_authenticates_validates_and_persists_completions() {
        let dir = tempfile::tempdir().unwrap();
        let shared = Arc::new(Mutex::new(Shared {
            saved: Saved::default(),
            model: Model::default(),
            dir: dir.path().to_owned(),
            error: None,
        }));
        start(shared.clone()).unwrap();
        let info: BridgeInfo =
            serde_json::from_reader(File::open(dir.path().join("bridge.json")).unwrap()).unwrap();
        let start = r#"{"source":"opencode","session":"s","kind":"start","id":"a","timestamp":1}"#;
        let finish =
            r#"{"source":"opencode","session":"s","kind":"success","id":"b","timestamp":2}"#;
        assert!(request(info.port, "wrong", start, false).starts_with("HTTP/1.1 403"));
        assert!(request(info.port, &info.token, start, true).starts_with("HTTP/1.1 403"));
        assert!(request(info.port, &info.token, "{}", false).starts_with("HTTP/1.1 400"));
        assert!(request(info.port, &info.token, start, false).starts_with("HTTP/1.1 204"));
        assert!(request(info.port, &info.token, finish, false).starts_with("HTTP/1.1 204"));
        assert!(request(info.port, &info.token, finish, false).starts_with("HTTP/1.1 204"));
        let saved: Saved =
            serde_json::from_reader(File::open(dir.path().join("settings.json")).unwrap()).unwrap();
        assert_eq!(saved.acorns, 1);
    }
}
