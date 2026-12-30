//! The ticks a port's setup step has (`prepare.options` in its setup file), shown before it runs (port_prepare.rs): each
//! adds its arguments while it's on. One with a license is only ever turned on by the player, who accepts the license by
//! ticking it. Which of them this computer is offered goes by its system and its graphics card.
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::BTreeMap;

/// What the player accepts by ticking an option, and where they can read it.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct License {
    pub name: String,
    pub url: String,
}

/// One option, as the file gives it.
#[derive(Debug, Clone, PartialEq)]
pub struct Choice {
    pub id: String,
    pub label: String,
    pub note: Option<String>,
    pub args: Vec<String>,
    /// The systems it's for. Empty: every one.
    os: Vec<String>,
    gpu: Option<Gpu>,
    pub license: Option<License>,
    starts_on: bool,
    pub required: bool,
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Gpu {
    /// An RTX card, the ones with what a port asks for this for (DLSS).
    Nvidia,
    Amd,
}

impl Gpu {
    fn is(self, name: &str) -> bool {
        let name = name.to_lowercase();
        match self {
            Gpu::Nvidia => name.contains("rtx"),
            Gpu::Amd => name.contains("amd") || name.contains("radeon"),
        }
    }
}

/// The player's answer to one option. `license`: the address of the license it had then, so a yes to one license isn't
/// taken for a yes to another.
#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
pub struct Answer {
    pub on: bool,
    #[serde(default)]
    pub license: Option<String>,
}

/// The player's answers by option, for each game of a pack whose setup step is its own ("" when it's the app's).
pub type Answers = BTreeMap<String, BTreeMap<String, Answer>>;

/// An option this computer is offered, and whether it's on.
#[derive(Debug, Clone, PartialEq)]
pub struct Tick {
    pub choice: Choice,
    pub on: bool,
    /// The player has said so, for this license. Otherwise it's how the option starts.
    pub answered: bool,
}

/// A field that may be left out. Outer None: it's there, and isn't what it should be.
fn field<'a, T>(o: &'a Map<String, Value>, name: &str, read: impl Fn(&'a Value) -> Option<T>) -> Option<Option<T>> {
    match o.get(name) {
        None => Some(None),
        Some(v) => read(v).map(Some),
    }
}

fn text(v: &Value, most: usize) -> Option<String> {
    v.as_str().map(str::trim).filter(|s| !s.is_empty()).map(|s| s.chars().take(most).collect())
}

fn strings(v: &Value) -> Option<Vec<String>> {
    v.as_array()?.iter().map(|s| s.as_str().map(str::to_string)).collect()
}

fn license(v: &Value) -> Option<License> {
    let url = v.get("url")?.as_str()?;
    let host = url.strip_prefix("https://")?;
    let whole = !host.is_empty() && !host.starts_with('/') && !url.contains(|c: char| c.is_whitespace() || c.is_control());
    whole.then_some(License { name: text(v.get("name")?, 120)?, url: url.into() })
}

fn choice(v: &Value) -> Option<Choice> {
    let o = v.as_object()?;
    let id = o.get("id")?.as_str()?;
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_') {
        return None;
    }
    let os = field(o, "os", strings)?.unwrap_or_default();
    if os.iter().any(|s| !matches!(s.as_str(), "windows" | "linux" | "macos")) {
        return None;
    }
    let license = field(o, "license", license)?;
    let starts_on = field(o, "default", Value::as_bool)?.unwrap_or(true) && license.is_none();
    Some(Choice {
        id: id.into(),
        label: text(o.get("label")?, 200)?,
        note: field(o, "note", Value::as_str)?.map(str::trim).filter(|n| !n.is_empty()).map(|n| n.chars().take(400).collect()),
        args: strings(o.get("args")?)?,
        os,
        gpu: field(o, "gpu", |v| match v.as_str()? {
            "nvidia" => Some(Gpu::Nvidia),
            "amd" => Some(Gpu::Amd),
            _ => None,
        })?,
        license,
        starts_on,
        required: field(o, "required", Value::as_bool)?.unwrap_or(false),
    })
}

/// The options the file gives its step, in its order. One that's badly written is left out, and so is a second with the
/// same id.
pub fn list(options: Option<&Value>) -> Vec<Choice> {
    let mut all: Vec<Choice> = Vec::new();
    for c in options.and_then(Value::as_array).into_iter().flatten().filter_map(choice) {
        if !all.iter().any(|a| a.id == c.id) {
            all.push(c);
        }
    }
    all
}

/// The options offered on `os` with this graphics card (looked up only when one asks), each on or off as the player
/// said, or as it starts.
pub fn ticks(choices: &[Choice], os: &str, gpu: impl FnOnce() -> Option<String>, answers: Option<&BTreeMap<String, Answer>>) -> Vec<Tick> {
    let here: Vec<&Choice> = choices.iter().filter(|c| c.os.is_empty() || c.os.iter().any(|s| s == os)).collect();
    let card = here.iter().any(|c| c.gpu.is_some()).then(gpu).flatten();
    here.into_iter()
        .filter(|c| c.gpu.is_none_or(|g| card.as_deref().is_some_and(|name| g.is(name))))
        .map(|c| {
            let said = answers.and_then(|a| a.get(&c.id)).filter(|a| a.license.as_deref() == c.license.as_ref().map(|l| l.url.as_str()));
            Tick { choice: c.clone(), on: said.map_or(c.starts_on, |a| a.on), answered: said.is_some() }
        })
        .collect()
}

/// The first option the step can't run without that's off.
pub fn required_off(ticks: &[Tick]) -> Option<&Choice> {
    ticks.iter().find(|t| t.choice.required && !t.on).map(|t| &t.choice)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn ids(choices: &[Choice]) -> Vec<&str> {
        choices.iter().map(|c| c.id.as_str()).collect()
    }

    fn on(ticks: &[Tick]) -> Vec<(&str, bool)> {
        ticks.iter().map(|t| (t.choice.id.as_str(), t.on)).collect()
    }

    fn said(list: &[(&str, bool, Option<&str>)]) -> BTreeMap<String, Answer> {
        list.iter().map(|(id, on, license)| (id.to_string(), Answer { on: *on, license: license.map(str::to_string) })).collect()
    }

    #[test]
    fn leaves_out_only_the_options_that_are_badly_written() {
        let good = json!({ "id": "a_1", "label": " HD art ", "note": "Takes longer.", "args": ["--hd"], "more": 1 });
        let with = |name: &str, value: Value| {
            let mut o = json!({ "id": "bad", "label": "Bad", "args": [] });
            o[name] = value;
            o
        };
        let license = |url: &str| with("license", json!({ "name": "Terms", "url": url }));
        let options = json!([
            good,
            "text",
            { "label": "No id", "args": [] },
            { "id": "no_label", "args": [] },
            { "id": "no_args", "label": "No args" },
            with("id", json!("Not Ok")),
            with("label", json!("  ")),
            with("args", json!("--one")),
            with("args", json!(["--one", 2])),
            with("note", json!(3)),
            with("os", json!("windows")),
            with("os", json!(["amiga"])),
            with("gpu", json!("voodoo")),
            with("default", json!("no")),
            with("required", json!("yes")),
            // Never shown as if it had none: ticking it wouldn't say what it accepts.
            with("license", Value::Null),
            with("license", json!({ "url": "https://example.com/terms" })),
            license("http://example.com/terms"),
            license("https://"),
            license("https://example.com/a b"),
            license("javascript:alert(1)"),
            { "id": "a_1", "label": "The same id", "args": ["--again"] },
            { "id": "last", "label": "Last", "args": [] },
        ]);
        let read = list(Some(&options));
        assert_eq!(ids(&read), ["a_1", "last"]);
        assert_eq!((read[0].label.as_str(), read[0].note.as_deref()), ("HD art", Some("Takes longer.")));
        assert!(list(None).is_empty());
        assert!(list(Some(&json!({ "id": "a" }))).is_empty());
    }

    #[test]
    fn a_license_starts_off_whatever_the_file_says_and_the_rest_on_unless_it_says() {
        let license = json!({ "name": "Terms", "url": "https://example.com/terms" });
        let read = list(Some(&json!([
            { "id": "sdk", "label": "SDK", "args": [], "license": license, "default": true },
            { "id": "tools", "label": "Tools", "args": [], "license": license, "required": true },
            { "id": "plain", "label": "Plain", "args": [] },
            { "id": "yes", "label": "Yes", "args": [], "default": true },
            { "id": "no", "label": "No", "args": [], "default": false },
        ])));
        let start = ticks(&read, "linux", || None, None);
        assert_eq!(on(&start), [("sdk", false), ("tools", false), ("plain", true), ("yes", true), ("no", false)]);
        assert!(start.iter().all(|t| !t.answered));
        assert_eq!(required_off(&start).map(|c| c.id.as_str()), Some("tools"));
        let terms = Some("https://example.com/terms");
        let answers = said(&[("sdk", true, terms), ("tools", true, terms), ("plain", false, None)]);
        let now = ticks(&read, "linux", || None, Some(&answers));
        assert_eq!(on(&now), [("sdk", true), ("tools", true), ("plain", false), ("yes", true), ("no", false)]);
        assert_eq!(now.iter().map(|t| t.answered).collect::<Vec<_>>(), [true, true, true, false, false]);
        assert_eq!(required_off(&now), None);
    }

    #[test]
    fn a_yes_to_one_license_is_not_a_yes_to_another() {
        let read = list(Some(&json!([{ "id": "sdk", "label": "SDK", "args": [], "license": { "name": "Terms", "url": "https://example.com/v2" } }])));
        // Said of the terms before these, and of the option when it had none.
        for before in [Some("https://example.com/v1"), None] {
            let now = ticks(&read, "linux", || None, Some(&said(&[("sdk", true, before)])));
            assert_eq!((now[0].on, now[0].answered), (false, false));
        }
    }

    #[test]
    fn is_offered_by_system_and_graphics_card_and_never_required_when_hidden() {
        let read = list(Some(&json!([
            { "id": "win", "label": "Windows", "args": [], "os": ["windows"], "default": false, "required": true },
            { "id": "unix", "label": "Unix", "args": [], "os": ["linux", "macos"] },
            { "id": "rtx", "label": "RTX", "args": [], "gpu": "nvidia" },
            { "id": "amd", "label": "AMD", "args": [], "gpu": "amd" },
        ])));
        let shown =
            |os: &str, card: Option<&str>| on(&ticks(&read, os, || card.map(str::to_string), None)).iter().map(|(id, _)| id.to_string()).collect::<Vec<_>>();
        assert_eq!(shown("windows", Some("NVIDIA GeForce RTX 4070")), ["win", "rtx"]);
        assert_eq!(shown("linux", Some("NVIDIA GeForce GTX 1080")), ["unix"]);
        assert_eq!(shown("macos", Some("AMD Radeon RX 7800 XT")), ["unix", "amd"]);
        assert_eq!(shown("linux", None), ["unix"]);
        assert!(required_off(&ticks(&read, "linux", || None, None)).is_none());
        assert!(required_off(&ticks(&read, "windows", || None, None)).is_some());
        // A hidden one stays off, whatever was said on another computer.
        assert!(ticks(&read, "linux", || None, Some(&said(&[("win", true, None)]))).iter().all(|t| t.choice.id != "win"));
        // The card isn't looked up when no option here asks.
        ticks(&read[..2], "linux", || panic!("looked up"), None);
    }
}
