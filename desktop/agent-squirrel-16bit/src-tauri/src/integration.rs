use serde_json::json;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

const PLUGIN: &str = include_str!("opencode.js");

fn hook_file() -> Result<PathBuf, String> {
    let home = dirs::home_dir().ok_or("Cannot find home directory")?;
    let copilot = std::env::var_os("COPILOT_HOME")
        .map(PathBuf::from)
        .unwrap_or(home.join(".copilot"));
    Ok(copilot
        .join("hooks")
        .join("agent-squirrel-16bit-desktop.json"))
}

fn plugin_file() -> Result<PathBuf, String> {
    let home = dirs::home_dir().ok_or("Cannot find home directory")?;
    let config = std::env::var_os("OPENCODE_CONFIG_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            std::env::var_os("XDG_CONFIG_HOME")
                .map(PathBuf::from)
                .unwrap_or(home.join(".config"))
                .join("opencode")
        });
    Ok(config
        .join("plugin")
        .join("agent-squirrel-16bit-desktop.js"))
}

fn hook_config() -> Result<String, String> {
    let executable = std::env::current_exe().map_err(|e| e.to_string())?;
    let executable = executable
        .to_str()
        .ok_or("Executable path is not valid Unicode")?;
    hook_config_for(executable)
}

fn hook_config_for(executable: &str) -> Result<String, String> {
    let mut hooks = serde_json::Map::new();
    for event in [
        "userPromptSubmitted",
        "preToolUse",
        "postToolUse",
        "postToolUseFailure",
        "agentStop",
        "errorOccurred",
        "sessionEnd",
        "subagentStart",
        "subagentStop",
    ] {
        let bash_path = format!("'{}'", executable.replace('\'', "'\\''"));
        let ps_path = format!("'{}'", executable.replace('\'', "''"));
        hooks.insert(event.into(), json!([{
            "type": "command",
            "bash": format!("if [ -x {bash_path} ]; then {bash_path} --squirrel-hook '{event}' || :; fi"),
            "powershell": format!("if (Test-Path -LiteralPath {ps_path} -PathType Leaf) {{ try {{ & {ps_path} '--squirrel-hook' '{event}' }} catch {{ [Console]::Error.WriteLine($_) }} }}; exit 0"),
            "timeoutSec": 2
        }]));
    }
    serde_json::to_string_pretty(&json!({ "version": 1, "hooks": hooks }))
        .map_err(|e| e.to_string())
}

fn write_new(path: &Path, contents: &str) -> Result<(), String> {
    fs::create_dir_all(path.parent().ok_or("Invalid integration path")?)
        .map_err(|e| e.to_string())?;
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|e| {
            format!(
                "Cannot create {}: {e}. Existing files are never overwritten.",
                path.display()
            )
        })?;
    file.write_all(contents.as_bytes())
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn configure(source: &str, install: bool) -> Result<String, String> {
    let (path, contents) = match source {
        "copilot" => (hook_file()?, hook_config()?),
        "opencode" => (plugin_file()?, PLUGIN.to_owned()),
        _ => return Err("Unknown integration".into()),
    };
    if install {
        write_new(&path, &contents)?;
    } else {
        let current = fs::read_to_string(&path)
            .map_err(|e| format!("Cannot read {}: {e}", path.display()))?;
        if current != contents {
            return Err(format!(
                "{} differs from the installed integration; remove it manually after reviewing it.",
                path.display()
            ));
        }

        fs::remove_file(&path).map_err(|e| e.to_string())?;
    }
    Ok(format!(
        "{} {}. Restart the CLI to apply the change.",
        source,
        if install { "enabled" } else { "removed" }
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn setup_never_overwrites_existing_files() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("plugin").join("squirrel.js");
        write_new(&path, "original").unwrap();
        assert!(write_new(&path, "replacement").is_err());
        assert_eq!(fs::read_to_string(path).unwrap(), "original");
    }

    #[test]
    fn hooks_are_guarded_and_fail_open() {
        let value: serde_json::Value = serde_json::from_str(&hook_config().unwrap()).unwrap();
        for event in ["preToolUse", "agentStop", "sessionEnd"] {
            let hook = &value["hooks"][event][0];
            assert!(hook["bash"]
                .as_str()
                .unwrap()
                .contains(&format!("--squirrel-hook '{event}' || :")));
            assert!(hook["powershell"].as_str().unwrap().ends_with("exit 0"));
        }
    }

    #[cfg(unix)]
    #[test]
    fn bash_hook_ignores_missing_or_failing_executable() {
        use std::os::unix::fs::PermissionsExt;
        use std::process::Command;

        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("squirrel's app");
        let config: serde_json::Value =
            serde_json::from_str(&hook_config_for(path.to_str().unwrap()).unwrap()).unwrap();
        let command = config["hooks"]["preToolUse"][0]["bash"].as_str().unwrap();
        assert!(Command::new("bash")
            .arg("-c")
            .arg(command)
            .status()
            .unwrap()
            .success());
        fs::write(&path, "#!/bin/sh\nexit 42\n").unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o700)).unwrap();
        assert!(Command::new("bash")
            .arg("-c")
            .arg(command)
            .status()
            .unwrap()
            .success());
    }
}
