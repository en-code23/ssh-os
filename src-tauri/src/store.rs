//! Persistent app data (servers, settings, shortcuts, known host keys) in a JSON
//! file in the app data dir. Passwords/passphrases live in the OS keychain.
use serde_json::{json, Map, Value};
use std::path::PathBuf;

/// iOS only: secrets file used when the Keychain is unavailable
static SECRET_FALLBACK: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();
use std::sync::Mutex;

/// Keychain service name. Debug builds with SSHOS_TEST_PROFILE use a separate one so
/// automated tests never read or write the real app's saved passwords.
fn keyring_service() -> &'static str {
    #[cfg(debug_assertions)]
    if std::env::var("SSHOS_TEST_PROFILE").is_ok() {
        return "SSH OS (test)";
    }
    "SSH OS"
}

/// Keychain access. keyring's convenience API has no iOS backend, so iOS sets Apple's
/// data-protection keychain store up itself.
mod kc {
    #[cfg(not(target_os = "ios"))]
    fn entry(id: &str) -> Option<keyring::Entry> {
        keyring::Entry::new(super::keyring_service(), id).ok()
    }
    #[cfg(target_os = "ios")]
    fn entry(id: &str) -> Option<keyring_core::Entry> {
        static READY: std::sync::OnceLock<bool> = std::sync::OnceLock::new();
        let ok = *READY.get_or_init(|| match apple_native_keyring_store::protected::Store::new() {
            Ok(store) => {
                keyring_core::set_default_store(store);
                true
            }
            Err(_) => false,
        });
        if !ok {
            return None;
        }
        keyring_core::Entry::new(super::keyring_service(), id).ok()
    }
    pub fn get(id: &str) -> Option<String> {
        entry(id)?.get_password().ok()
    }
    pub fn set(id: &str, value: &str) -> bool {
        entry(id).map(|e| e.set_password(value).is_ok()).unwrap_or(false)
    }
    pub fn delete(id: &str) -> bool {
        entry(id).map(|e| { let _ = e.delete_credential(); true }).unwrap_or(false)
    }
}

pub struct Store {
    path: PathBuf,
    data: Mutex<Value>,
}

fn default_commands() -> Value {
    json!([
      { "id": "qc-uptime", "name": "Uptime", "command": "uptime", "color": "#30d158" },
      { "id": "qc-disk", "name": "Disk Usage", "command": "df -h", "color": "#0a84ff" },
      { "id": "qc-mem", "name": "Memory", "command": "free -h", "color": "#bf5af2" },
      { "id": "qc-update", "name": "Check Updates", "command": "apt list --upgradable 2>/dev/null | head -50", "color": "#ff9f0a" },
      { "id": "qc-ports", "name": "Listening Ports", "command": "ss -tulpn 2>/dev/null || netstat -tulpn", "color": "#64d2ff" },
      { "id": "qc-docker", "name": "Docker Containers", "command": "docker ps --format \"table {{.Names}}\\t{{.Status}}\\t{{.Ports}}\"", "color": "#0a84ff" },
      { "id": "qc-temp", "name": "CPU Temperature", "command": "vcgencmd measure_temp 2>/dev/null || cat /sys/class/thermal/thermal_zone0/temp | awk '{printf \"%.1f°C\\n\", $1/1000}'", "color": "#ff453a" },
      { "id": "qc-failed", "name": "Failed Services", "command": "systemctl --failed --no-pager", "color": "#ff375f" }
    ])
}

impl Store {
    pub fn load(dir: PathBuf) -> Self {
        // The iOS Simulator has no usable Keychain for unsigned builds, so it keeps secrets in a
        // sandbox file instead. Real devices always use the Keychain (no plaintext fallback).
        #[cfg(all(target_os = "ios", any(target_abi = "sim", target_arch = "x86_64")))]
        let _ = SECRET_FALLBACK.set(dir.join("secrets.json"));
        // On devices, never keep a plaintext secrets file around (e.g. left over from a 2.6.1 build).
        #[cfg(all(target_os = "ios", not(any(target_abi = "sim", target_arch = "x86_64"))))]
        let _ = std::fs::remove_file(dir.join("secrets.json"));
        let _ = std::fs::create_dir_all(&dir);
        let path = dir.join("ssh-os.json");
        let mut data: Value = std::fs::read_to_string(&path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_else(|| {
                // First run: import servers/settings from the Electron version (passwords
                // were encrypted with Electron's safeStorage and can't be carried over).
                let legacy = if cfg!(debug_assertions) && std::env::var("SSHOS_TEST_PROFILE").is_ok() { None } else { dirs::config_dir().map(|d| d.join("SSH OS").join("ssh-os.json")) };
                let mut v = legacy
                    .and_then(|p| std::fs::read_to_string(p).ok())
                    .and_then(|s| serde_json::from_str::<Value>(&s).ok())
                    .unwrap_or_else(|| json!({}));
                if let Some(servers) = v.get_mut("servers").and_then(|s| s.as_array_mut()) {
                    for s in servers.iter_mut() {
                        if let Some(o) = s.as_object_mut() {
                            o.remove("secret");
                        }
                    }
                }
                v
            });
        let o = data.as_object_mut().expect("object");
        o.entry("servers").or_insert_with(|| json!([]));
        o.entry("quickCommands").or_insert_with(default_commands);
        o.entry("settings").or_insert_with(|| json!({}));
        o.entry("knownHosts").or_insert_with(|| json!({}));
        let s = Self { path, data: Mutex::new(data) };
        s.save();
        s
    }

    fn save(&self) {
        let d = self.data.lock().unwrap();
        let tmp = self.path.with_extension("json.tmp");
        if std::fs::write(&tmp, serde_json::to_vec_pretty(&*d).unwrap()).is_ok() {
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600));
            }
            let _ = std::fs::rename(&tmp, &self.path);
        }
    }

    // ---------------- secrets ----------------
    /// iOS fallback: a file inside the app's own sandbox (encrypted by iOS Data Protection),
    /// used only when the Keychain refuses to store a secret (e.g. unsigned simulator builds).
    fn fallback_read() -> Value {
        SECRET_FALLBACK.get().and_then(|f| std::fs::read_to_string(f).ok()).and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_else(|| json!({}))
    }
    fn fallback_write(all: &Value) {
        if let Some(f) = SECRET_FALLBACK.get() {
            let _ = std::fs::write(f, all.to_string());
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(f, std::fs::Permissions::from_mode(0o600));
            }
        }
    }

    /// Debug test profile: secrets in a scratch file next to the test data, never the keychain
    /// (rebuilt debug binaries would otherwise trigger keychain permission prompts).
    fn test_secrets_file() -> Option<PathBuf> {
        #[cfg(debug_assertions)]
        if let Ok(p) = std::env::var("SSHOS_TEST_PROFILE") {
            return Some(PathBuf::from(p).join("test-secrets.json"));
        }
        None
    }

    /// Folder of the app data (keys created by SSH OS live in its keys/ subfolder).
    pub fn data_dir(&self) -> PathBuf {
        self.path.parent().map(|p| p.to_path_buf()).unwrap_or_default()
    }

    /// Resolves a private key path: `app:keys/…` is relative to the app data folder (it moves
    /// on iOS with every app update), `~/…` to the home folder.
    pub fn resolve_key_path(&self, p: &str) -> Option<PathBuf> {
        if let Some(rest) = p.strip_prefix("app:") {
            if rest.is_empty() || rest.starts_with('/') || rest.split('/').any(|c| c == ".." || c.is_empty()) {
                return None;
            }
            return Some(self.data_dir().join(rest));
        }
        if let Some(rest) = p.strip_prefix('~') {
            return Some(PathBuf::from(format!("{}{}", dirs::home_dir().unwrap_or_default().display(), rest)));
        }
        Some(PathBuf::from(p))
    }

    /// Password saved for `sudo` on this server.
    pub fn sudo_password(&self, id: &str) -> Option<String> {
        Self::secret(id).get("sudoPassword").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).map(String::from)
    }

    /// Saves the login password as the sudo password (the user chose to).
    pub fn sudo_use_login(&self, id: &str) -> bool {
        let mut sec = Self::secret(id);
        match sec.get("password").and_then(|v| v.as_str()).filter(|s| !s.is_empty()).map(String::from) {
            Some(p) => {
                sec.insert("sudoPassword".into(), json!(p));
                Self::set_secret(id, &sec);
                true
            }
            None => false,
        }
    }

    /// (saved for sudo, login password saved)
    pub fn sudo_state(&self, id: &str) -> (bool, bool) {
        let sec = Self::secret(id);
        let has = |k: &str| sec.get(k).and_then(|v| v.as_str()).map(|s| !s.is_empty()).unwrap_or(false);
        (has("sudoPassword"), has("password"))
    }

    pub fn set_sudo_password(&self, id: &str, pw: Option<&str>) {
        let mut sec = Self::secret(id);
        match pw.filter(|p| !p.is_empty()) {
            Some(p) => { sec.insert("sudoPassword".into(), json!(p)); }
            None => { sec.remove("sudoPassword"); }
        }
        Self::set_secret(id, &sec);
    }

    fn secret(id: &str) -> Map<String, Value> {
        if let Some(f) = Self::test_secrets_file() {
            let all: Value = std::fs::read_to_string(f).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_else(|| json!({}));
            return all[id].as_object().cloned().unwrap_or_default();
        }
        kc::get(id)
            .and_then(|s| serde_json::from_str::<Value>(&s).ok())
            .and_then(|v| v.as_object().cloned())
            .or_else(|| Self::fallback_read()[id].as_object().cloned())
            .unwrap_or_default()
    }

    fn set_secret(id: &str, sec: &Map<String, Value>) {
        let has = sec.values().any(|v| v.as_str().map(|s| !s.is_empty()).unwrap_or(false));
        if let Some(f) = Self::test_secrets_file() {
            let mut all: Value = std::fs::read_to_string(&f).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_else(|| json!({}));
            if has { all[id] = Value::Object(sec.clone()) } else if let Some(o) = all.as_object_mut() { o.remove(id); }
            let _ = std::fs::write(f, all.to_string());
            return;
        }
        let stored = if has { kc::set(id, &Value::Object(sec.clone()).to_string()) } else { kc::delete(id) };
        // keep the fallback file in sync (only ever used where SECRET_FALLBACK is set: the iOS Simulator)
        if SECRET_FALLBACK.get().is_some() {
            let mut all = Self::fallback_read();
            if has && !stored {
                all[id] = Value::Object(sec.clone());
            } else if let Some(o) = all.as_object_mut() {
                o.remove(id);
            }
            Self::fallback_write(&all);
        }
    }

    fn public(s: &Value, sec: &Map<String, Value>) -> Value {
        let mut o = s.as_object().cloned().unwrap_or_default();
        o.insert("hasPassword".into(), json!(sec.get("password").and_then(|v| v.as_str()).map(|s| !s.is_empty()).unwrap_or(false)));
        o.insert("hasSudoPassword".into(), json!(sec.get("sudoPassword").and_then(|v| v.as_str()).map(|s| !s.is_empty()).unwrap_or(false)));
        o.insert("hasPassphrase".into(), json!(sec.get("passphrase").and_then(|v| v.as_str()).map(|s| !s.is_empty()).unwrap_or(false)));
        Value::Object(o)
    }

    // ---------------- servers ----------------
    pub fn list_servers(&self) -> Value {
        let d = self.data.lock().unwrap();
        let list = d["servers"].as_array().cloned().unwrap_or_default();
        drop(d);
        Value::Array(list.iter().map(|s| Self::public(s, &Self::secret(s["id"].as_str().unwrap_or("")))).collect())
    }

    /// Server config including `password` / `passphrase` from the keychain.
    pub fn server_with_secrets(&self, id: &str) -> Option<Value> {
        let d = self.data.lock().unwrap();
        let s = d["servers"].as_array()?.iter().find(|s| s["id"] == id)?.clone();
        drop(d);
        let mut o = s.as_object().cloned()?;
        for (k, v) in Self::secret(id) {
            o.insert(k, v);
        }
        Some(Value::Object(o))
    }

    pub fn save_server(&self, input: &Value) -> Value {
        let mut o = input.as_object().cloned().unwrap_or_default();
        let id = o
            .get("id")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(String::from)
            .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
        let mut sec = Self::secret(&id);
        let clear = o.get("clearPassword").and_then(|v| v.as_bool()).unwrap_or(false);
        if clear {
            sec.remove("password");
        }
        for k in ["password", "passphrase"] {
            if let Some(v) = o.get(k).and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
                sec.insert(k.into(), json!(v));
            }
        }
        for k in ["password", "passphrase", "hasPassword", "hasPassphrase", "hasSudoPassword", "sudoPassword", "clearPassword", "secret"] {
            o.remove(k);
        }
        o.insert("id".into(), json!(id));
        if o.get("createdAt").and_then(|v| v.as_u64()).unwrap_or(0) == 0 {
            o.insert("createdAt".into(), json!(now_ms()));
        }
        Self::set_secret(&id, &sec);
        let stored = Value::Object(o);
        {
            let mut d = self.data.lock().unwrap();
            let arr = d["servers"].as_array_mut().unwrap();
            if let Some(pos) = arr.iter().position(|s| s["id"] == id.as_str()) {
                arr[pos] = stored.clone();
            } else {
                arr.push(stored.clone());
            }
        }
        self.save();
        Self::public(&stored, &sec)
    }

    pub fn touch_server(&self, id: &str) {
        {
            let mut d = self.data.lock().unwrap();
            if let Some(s) = d["servers"].as_array_mut().and_then(|a| a.iter_mut().find(|s| s["id"] == id)) {
                s["lastConnectedAt"] = json!(now_ms());
            }
        }
        self.save();
    }

    pub fn delete_server(&self, id: &str) {
        {
            let mut d = self.data.lock().unwrap();
            if let Some(a) = d["servers"].as_array_mut() {
                a.retain(|s| s["id"] != id);
            }
            if let Some(a) = d["quickCommands"].as_array_mut() {
                a.retain(|c| c["serverId"] != id);
            }
        }
        Self::set_secret(id, &Map::new());
        self.save();
    }

    // ---------------- misc ----------------
    pub fn get(&self, key: &str) -> Value {
        self.data.lock().unwrap()[key].clone()
    }

    pub fn set(&self, key: &str, v: Value) {
        self.data.lock().unwrap()[key] = v;
        self.save();
    }

    pub fn patch_settings(&self, patch: &Value) -> Value {
        let out = {
            let mut d = self.data.lock().unwrap();
            if let (Some(s), Some(p)) = (d["settings"].as_object_mut(), patch.as_object()) {
                for (k, v) in p {
                    s.insert(k.clone(), v.clone());
                }
            }
            d["settings"].clone()
        };
        self.save();
        out
    }

    pub fn known_host(&self, key: &str) -> Option<String> {
        self.data.lock().unwrap()["knownHosts"][key].as_str().map(String::from)
    }

    pub fn set_known_host(&self, key: &str, fp: Option<&str>) {
        {
            let mut d = self.data.lock().unwrap();
            let kh = d["knownHosts"].as_object_mut().unwrap();
            match fp {
                Some(f) => {
                    kh.insert(key.into(), json!(f));
                }
                None => {
                    kh.remove(key);
                }
            }
        }
        self.save();
    }
}

pub fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}
