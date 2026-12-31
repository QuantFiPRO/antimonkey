use serde::Serialize;
use std::path::PathBuf;
use std::process::Command;

/// One `ssh` invocation may not take longer than this before we give up.
pub const SSH_TIMEOUT_SECS: u32 = 20;

#[derive(Clone, Debug)]
pub enum Source {
    /// `ssh -o BatchMode=yes <target> cat <dir>/<file>`
    Ssh { target: String, dir: String },
    /// A folder on this machine (tests, or a synced copy of the deltas).
    Local { dir: PathBuf },
}

impl Source {
    pub fn from_creds(creds: &super::super::env::Credentials) -> Option<Source> {
        if let Some(dir) = creds.collector_local_dir.as_ref().filter(|s| !s.trim().is_empty()) {
            return Some(Source::Local { dir: PathBuf::from(dir.trim()) });
        }
        match (creds.collector_ssh.as_ref(), creds.collector_dir.as_ref()) {
            (Some(t), Some(d)) if !t.trim().is_empty() && !d.trim().is_empty() => {
                Some(Source::Ssh { target: t.trim().to_string(), dir: d.trim().trim_end_matches('/').to_string() })
            }
            _ => None,
        }
    }

    /// The deployed collector preserves the original account at the configured
    /// delta path and stores additional accounts under `accounts/<handle>/deltas`.
    pub fn for_account(creds: &super::super::env::Credentials, username: &str) -> Option<Source> {
        let base = Self::from_creds(creds)?;
        if username.eq_ignore_ascii_case(super::super::DEFAULT_ACCOUNT_USERNAME) {
            return Some(base);
        }
        let slug = super::super::account_key(username);
        Some(match base {
            Source::Local { dir } => {
                let root = if dir.file_name().and_then(|part| part.to_str()).is_some_and(|part| part.eq_ignore_ascii_case("deltas")) {
                    dir.parent().unwrap_or(&dir).to_path_buf()
                } else {
                    dir
                };
                Source::Local { dir: root.join("accounts").join(slug).join("deltas") }
            }
            Source::Ssh { target, dir } => {
                let root = dir.strip_suffix("/deltas").unwrap_or(&dir);
                Source::Ssh { target, dir: format!("{root}/accounts/{slug}/deltas") }
            }
        })
    }

    pub fn label(&self) -> String {
        match self {
            Source::Ssh { target, dir } => format!("{target}:{dir}"),
            Source::Local { dir } => dir.display().to_string(),
        }
    }

    /// Reads one file from the source. Names are validated so a hostile
    /// manifest cannot make us `cat` something else.
    pub fn read(&self, name: &str) -> Result<Vec<u8>, String> {
        if name.is_empty() || name.contains('/') || name.contains('\\') || name.contains("..") || name.contains(' ') {
            return Err(format!("refusing to read suspicious delta name {name:?}"));
        }
        match self {
            Source::Local { dir } => std::fs::read(dir.join(name)).map_err(|e| format!("{}: {e}", dir.join(name).display())),
            Source::Ssh { target, dir } => ssh_cat(target, &format!("{dir}/{name}")),
        }
    }
}

/// How a remote `run` ended. The collector's exit codes are a stable contract
/// (`collector/antimonkey_collector.py`: EXIT_OK/X_ERROR/CONFIG/NO_CURSOR/LOCKED).
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum RunOutcome {
    Ok,
    AlreadyRunning,
    NoCursor,
    Config,
    XError,
    Unknown(i32),
}

impl RunOutcome {
    pub fn from_exit(code: i32) -> RunOutcome {
        match code {
            0 => RunOutcome::Ok,
            1 => RunOutcome::XError,
            2 => RunOutcome::Config,
            3 => RunOutcome::NoCursor,
            4 => RunOutcome::AlreadyRunning,
            other => RunOutcome::Unknown(other),
        }
    }

    /// `None` when the run succeeded; otherwise what the toast should say.
    pub fn message(&self) -> Option<String> {
        match self {
            RunOutcome::Ok => None,
            RunOutcome::AlreadyRunning => {
                Some("The collector is already running on Fedora; try again in a minute.".into())
            }
            RunOutcome::NoCursor => {
                Some("The collector has no cursor for this account yet; seed it on Fedora first.".into())
            }
            RunOutcome::Config => {
                Some("The collector on Fedora is misconfigured; check /etc/antimonkey-collector/env.".into())
            }
            RunOutcome::XError => {
                Some("X refused the collector's request. Your existing calendar is unchanged.".into())
            }
            RunOutcome::Unknown(code) => {
                Some(format!("The collector exited with code {code}. Your existing calendar is unchanged."))
            }
        }
    }
}

/// One on-demand collector run: where to ssh, and the exact argv to run there.
/// The argv is assembled from `X_COLLECTOR_RUN` plus a canonical handle, never
/// from anything the webview supplies.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RemoteRun {
    pub target: String,
    pub argv: Vec<String>,
}

impl RemoteRun {
    pub fn plan(creds: &super::super::env::Credentials, username: &str) -> Result<RemoteRun, String> {
        // Canonical handle or nothing: whatever the webview sent never reaches argv.
        let account = super::super::supported_account(Some(username))
            .ok_or_else(|| format!("@{} is not a collected account", username.trim().trim_start_matches('@')))?;
        let target = creds
            .collector_ssh
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .ok_or_else(|| "No collector host: set X_COLLECTOR_SSH in .env".to_string())?;
        let program = creds
            .collector_run
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .ok_or_else(|| "Collect now is unavailable: set X_COLLECTOR_RUN in .env".to_string())?;
        let mut argv: Vec<String> = program.split_whitespace().map(str::to_string).collect();
        if argv.is_empty() {
            return Err("Collect now is unavailable: X_COLLECTOR_RUN is empty".into());
        }
        argv.push("run".into());
        argv.push("--account".into());
        argv.push(account.to_string());
        Ok(RemoteRun { target: target.to_string(), argv })
    }
}

/// Runs one collector job on the Fedora box and reports how it ended. It only
/// triggers the run; whatever it produced arrives through an ordinary delta
/// import afterwards. Blocking - call it from a blocking task.
pub fn run_remote(plan: &RemoteRun) -> Result<(RunOutcome, String), String> {
    let mut cmd = Command::new(ssh_executable()?);
    cmd.args([
        "-o",
        "BatchMode=yes",
        "-o",
        &format!("ConnectTimeout={SSH_TIMEOUT_SECS}"),
        "-o",
        "ServerAliveInterval=5",
        "-o",
        "ServerAliveCountMax=3",
        &plan.target,
    ]);
    cmd.args(&plan.argv);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let out = cmd.output().map_err(|e| format!("could not start ssh: {e}"))?;
    let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
    let detail = if stdout.is_empty() { stderr } else { stdout };
    Ok((RunOutcome::from_exit(out.status.code().unwrap_or(-1)), detail))
}

fn ssh_cat(target: &str, remote_path: &str) -> Result<Vec<u8>, String> {
    let mut cmd = Command::new(ssh_executable()?);
    cmd.args([
        "-o",
        "BatchMode=yes",
        "-o",
        &format!("ConnectTimeout={SSH_TIMEOUT_SECS}"),
        "-o",
        "ServerAliveInterval=5",
        "-o",
        "ServerAliveCountMax=3",
        target,
        "cat",
        remote_path,
    ]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // No console window flashing behind the GUI.
        cmd.creation_flags(0x0800_0000);
    }
    let out = cmd.output().map_err(|e| format!("could not start ssh: {e}"))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(format!("ssh {target} cat {remote_path}: exit {} {}", out.status.code().unwrap_or(-1), err));
    }
    Ok(out.stdout)
}

/// Windows can register a bare `ssh` URI handler even when the OpenSSH CLI is
/// not on PATH. Launching that name from a GUI process then opens an app chooser
/// instead of failing quietly. Use the real inbox-client path or stop before
/// spawning anything. Unix keeps normal PATH resolution.
fn ssh_executable() -> Result<PathBuf, String> {
    #[cfg(windows)]
    {
        let windows_dir = std::env::var_os("SystemRoot")
            .or_else(|| std::env::var_os("WINDIR"))
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(r"C:\Windows"));
        let executable = windows_dir.join("System32").join("OpenSSH").join("ssh.exe");
        if executable.is_file() {
            Ok(executable)
        } else {
            Err(format!(
                "OpenSSH client was not found at {}; collector import skipped",
                executable.display()
            ))
        }
    }
    #[cfg(not(windows))]
    {
        Ok(PathBuf::from("ssh"))
    }
}
