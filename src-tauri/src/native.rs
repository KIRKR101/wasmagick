use serde_json::{Value, json};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Write},
    path::Path,
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
        mpsc,
    },
    time::Duration,
};
#[cfg(windows)]
use std::os::windows::process::CommandExt;

type Reply = Result<Value, String>;
type Pending = Arc<Mutex<HashMap<u64, mpsc::Sender<Reply>>>>;

pub struct NativeWorker {
    stdin: Mutex<ChildStdin>,
    child: Mutex<Child>,
    pending: Pending,
    next_id: AtomicU64,
}

impl NativeWorker {
    pub fn start(root: &Path) -> Result<Self, String> {
        let executable = root.join(if cfg!(windows) { "node.exe" } else { "node" });
        let mut command = Command::new(executable);
        #[cfg(windows)]
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW
        let mut child = command
            .arg(root.join("electron/webview-worker.cjs"))
            .current_dir(root)
            .env("WASMAGICK_BUNDLE_ROOT", root)
            .env_remove("NODE_OPTIONS")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit())
            .spawn()
            .map_err(|e| format!("Could not start native image worker: {e}"))?;
        let stdin = child.stdin.take().ok_or("Missing worker input")?;
        let stdout = child.stdout.take().ok_or("Missing worker output")?;
        let pending: Pending = Arc::new(Mutex::new(HashMap::new()));
        let replies = Arc::clone(&pending);
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines() {
                let Ok(line) = line else { break };
                let Ok(message) = serde_json::from_str::<Value>(&line) else {
                    continue;
                };
                let Some(id) = message.get("id").and_then(Value::as_u64) else {
                    continue;
                };
                if let Some(sender) = replies.lock().unwrap().remove(&id) {
                    let result = match message.get("error").and_then(Value::as_str) {
                        Some(error) => Err(error.to_owned()),
                        None => Ok(message.get("result").cloned().unwrap_or(Value::Null)),
                    };
                    let _ = sender.send(result);
                }
            }
            for (_, sender) in replies.lock().unwrap().drain() {
                let _ = sender.send(Err("Native image worker exited".into()));
            }
        });
        Ok(Self {
            stdin: Mutex::new(stdin),
            child: Mutex::new(child),
            pending,
            next_id: AtomicU64::new(1),
        })
    }

    pub fn call(&self, method: String, payload: Value) -> Reply {
        const METHODS: &[&str] = &[
            "is-native-available",
            "native-version",
            "native-versions",
            "native-raw-available",
            "native-formats",
            "process-native",
            "cancel-native",
            "font-metrics",
            "fonts-list",
            "fonts-read",
        ];
        if !METHODS.contains(&method.as_str()) {
            return Err("Unknown native operation".into());
        }
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let (sender, receiver) = mpsc::channel();
        self.pending.lock().unwrap().insert(id, sender);
        let message = format!(
            "{}\n",
            json!({ "id": id, "method": method, "payload": payload })
        );
        if let Err(e) = self.stdin.lock().unwrap().write_all(message.as_bytes()) {
            self.pending.lock().unwrap().remove(&id);
            return Err(format!("Native worker input failed: {e}"));
        }
        match receiver.recv_timeout(Duration::from_secs(180)) {
            Ok(result) => result,
            Err(e) => {
                self.pending.lock().unwrap().remove(&id);
                Err(format!("Native worker failed: {e}"))
            }
        }
    }
}

impl Drop for NativeWorker {
    fn drop(&mut self) {
        if let Ok(child) = self.child.get_mut() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn staged_worker_reports_native_engines() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("resources/desktop-runtime");
        if !root.exists() {
            return;
        }
        let worker = NativeWorker::start(&root).expect("start worker");
        let result = worker
            .call("native-versions".into(), Value::Null)
            .expect("query engines");
        assert!(result["magick"].as_str().unwrap().starts_with("7."));
        assert!(result["sharp"].as_str().is_some());
    }
}
