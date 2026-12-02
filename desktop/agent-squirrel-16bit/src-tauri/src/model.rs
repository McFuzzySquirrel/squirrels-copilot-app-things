use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Settings {
    pub speed: String,
    pub show_legend: bool,
    pub theme: String,
    pub birthday: String,
    pub floating: bool,
    pub transparent: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            speed: "normal".into(),
            show_legend: true,
            theme: "auto".into(),
            birthday: String::new(),
            floating: false,
            transparent: false,
        }
    }
}

impl Settings {
    pub fn set(&mut self, key: &str, value: &Value) -> Result<(), String> {
        match (key, value) {
            ("speed", Value::String(v))
                if ["slow", "normal", "fast", "off"].contains(&v.as_str()) =>
            {
                self.speed = v.clone()
            }
            ("theme", Value::String(v))
                if [
                    "auto",
                    "classic",
                    "christmas",
                    "halloween",
                    "easter",
                    "newyear",
                    "valentines",
                    "pride",
                    "birthday",
                ]
                .contains(&v.as_str()) =>
            {
                self.theme = v.clone()
            }
            ("birthday", Value::String(v)) if valid_birthday(v) => self.birthday = v.clone(),
            ("showLegend", Value::Bool(v)) => self.show_legend = *v,
            _ => return Err("Invalid setting".into()),
        }
        Ok(())
    }
    pub fn validate(&self) -> Result<(), String> {
        let mut copy = Self::default();
        copy.set("speed", &Value::String(self.speed.clone()))?;
        copy.set("theme", &Value::String(self.theme.clone()))?;
        copy.set("birthday", &Value::String(self.birthday.clone()))?;
        Ok(())
    }
}

fn valid_birthday(s: &str) -> bool {
    if s.is_empty() {
        return true;
    }
    let b = s.as_bytes();
    if b.len() != 5 || b[2] != b'-' || ![0, 1, 3, 4].iter().all(|i| b[*i].is_ascii_digit()) {
        return false;
    }
    let month = ((b[0] - b'0') * 10 + b[1] - b'0') as usize;
    let day = (b[3] - b'0') * 10 + b[4] - b'0';
    let days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    month > 0 && month <= 12 && day > 0 && day <= days[month - 1]
}

#[derive(Default, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Saved {
    pub settings: Settings,
    pub acorns: u64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Event {
    pub source: String,
    pub session: String,
    pub kind: String,
    pub id: String,
    pub timestamp: u64,
    #[serde(default)]
    pub tool: String,
}

impl Event {
    pub fn validate(&self) -> Result<(), String> {
        if !["copilot", "opencode"].contains(&self.source.as_str())
            || self.session.is_empty()
            || self.session.len() > 200
            || self.id.is_empty()
            || self.id.len() > 200
            || self.tool.len() > 100
            || ![
                "start",
                "success",
                "stop",
                "failure",
                "end",
                "tool_start",
                "tool_end",
                "subagent_start",
                "subagent_end",
            ]
            .contains(&self.kind.as_str())
        {
            return Err("Invalid event".into());
        }
        Ok(())
    }
}

struct Session {
    state: &'static str,
    pending: bool,
    tools: usize,
    subagents: usize,
    last_timestamp: u64,
    updated: Instant,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    activity: &'static str,
    label: &'static str,
    active_tools: usize,
    active_subagents: usize,
    acorns: u64,
}

#[derive(Default)]
pub struct Model {
    sessions: HashMap<(String, String), Session>,
    seen: HashSet<(String, String)>,
}

impl Model {
    pub fn observe(&mut self, event: Event) -> bool {
        self.expire();
        if !self.seen.insert((event.source.clone(), event.id.clone())) {
            return false;
        }
        // Bound memory use without retaining session data indefinitely.
        if self.seen.len() > 10_000 {
            self.seen.clear();
        }
        let key = (event.source.clone(), event.session);
        if event.kind == "end" {
            if self
                .sessions
                .get(&key)
                .is_some_and(|s| event.timestamp >= s.last_timestamp)
            {
                self.sessions.remove(&key);
            }

            return false;
        }
        let session = self.sessions.entry(key).or_insert(Session {
            state: "idle",
            pending: false,
            tools: 0,
            subagents: 0,
            last_timestamp: 0,
            updated: Instant::now(),
        });
        if event.timestamp < session.last_timestamp {
            return false;
        }
        session.last_timestamp = event.timestamp;
        session.updated = Instant::now();
        let mut earned = false;
        match event.kind.as_str() {
            "start" => {
                session.pending = true;
                session.state = "thinking";
            }
            "tool_start" => {
                session.tools = session.tools.saturating_add(1).min(1000);
                let name = event.tool.to_lowercase();
                session.state = if ["grep", "glob", "search", "rg"]
                    .iter()
                    .any(|n| name.contains(n))
                {
                    "searching"
                } else if ["edit", "write", "patch", "create"]
                    .iter()
                    .any(|n| name.contains(n))
                {
                    "writing"
                } else if ["read", "view"].iter().any(|n| name.contains(n)) {
                    "reading"
                } else {
                    "working"
                };
            }
            "tool_end" if session.tools > 0 => {
                session.tools -= 1;
                session.state = if session.tools > 0 {
                    "working"
                } else {
                    "thinking"
                };
            }
            "subagent_start" => {
                session.subagents = session.subagents.saturating_add(1).min(1000);
            }
            "subagent_end" => {
                session.subagents = session.subagents.saturating_sub(1);
            }
            "success" if session.pending => {
                earned = event.source == "opencode";
                session.pending = false;
                session.state = "done";
                session.tools = 0;
                session.subagents = 0;
            }
            "stop" => {
                session.pending = false;
                if session.state != "error" {
                    session.state = "done";
                }
                session.tools = 0;
                session.subagents = 0;
            }
            "failure" => {
                session.pending = false;
                session.state = "error";
                session.tools = 0;
                session.subagents = 0;
            }
            _ => {}
        }
        earned
    }

    fn expire(&mut self) {
        self.sessions
            .retain(|_, session| session.updated.elapsed() < Duration::from_secs(3600));
    }

    pub fn status(&mut self, acorns: u64) -> Status {
        self.expire();
        let priority = [
            "error",
            "waiting",
            "testing",
            "writing",
            "searching",
            "reading",
            "working",
            "thinking",
            "done",
            "idle",
        ];
        let activity = priority
            .into_iter()
            .find(|state| self.sessions.values().any(|s| s.state == *state))
            .unwrap_or("idle");
        let label = match activity {
            "error" => "Something needs attention",
            "waiting" => "Waiting for permission",
            "testing" => "Checking the work",
            "writing" => "Making changes",
            "searching" => "Looking for clues",
            "reading" => "Reading up",
            "working" => "Hard at work",
            "thinking" => "Thinking things through",
            "done" => "All done!",
            _ => "Waiting for a task",
        };
        Status {
            activity,
            label,
            active_tools: self.sessions.values().map(|s| s.tools).sum(),
            active_subagents: self.sessions.values().map(|s| s.subagents).sum(),
            acorns,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn event(source: &str, session: &str, kind: &str, id: &str, timestamp: u64) -> Event {
        Event {
            source: source.into(),
            session: session.into(),
            kind: kind.into(),
            id: id.into(),
            timestamp,
            tool: String::new(),
        }
    }

    #[test]
    fn combines_sessions_and_counts_only_observed_successes() {
        let mut model = Model::default();
        assert!(!model.observe(event("opencode", "a", "success", "1", 1)));
        assert!(!model.observe(event("opencode", "a", "start", "2", 2)));
        assert!(!model.observe(event("copilot", "b", "start", "3", 3)));
        assert!(model.observe(event("opencode", "a", "success", "4", 4)));
        assert!(!model.observe(event("opencode", "a", "success", "4", 4)));
        assert_eq!(model.status(1).activity, "thinking");
        assert!(!model.observe(event("copilot", "b", "stop", "5", 5)));
        assert_eq!(model.status(1).activity, "done");
    }

    #[test]
    fn ignores_old_and_failed_completions() {
        let mut model = Model::default();
        model.observe(event("opencode", "a", "start", "1", 2));
        model.observe(event("opencode", "a", "failure", "2", 4));
        assert!(!model.observe(event("opencode", "a", "success", "3", 3)));
        assert!(!model.observe(event("opencode", "a", "success", "4", 5)));
        assert_eq!(model.status(0).activity, "error");
    }

    #[test]
    fn validates_settings_and_event_shape() {
        let mut settings = Settings::default();
        assert!(settings
            .set("birthday", &Value::String("02-29".into()))
            .is_ok());
        assert!(settings
            .set("birthday", &Value::String("02-30".into()))
            .is_err());
        assert!(settings
            .set("speed", &Value::String("turbo".into()))
            .is_err());
        assert!(serde_json::from_str::<Event>(r#"{"source":"copilot","session":"s","kind":"start","id":"1","timestamp":1,"prompt":"secret"}"#).is_err());
    }

    #[test]
    fn end_clears_session_and_tool_counts_saturate() {
        let mut model = Model::default();
        model.observe(event("copilot", "a", "tool_end", "1", 1));
        assert_eq!(model.status(0).active_tools, 0);
        model.observe(event("copilot", "a", "start", "2", 2));
        model.observe(event("copilot", "a", "end", "3", 3));
        assert_eq!(model.status(0).activity, "idle");
    }
}
