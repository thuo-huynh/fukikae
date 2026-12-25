//! The daily reminder: once, at the chosen time, and only with something to review.
use chrono::{DateTime, Duration, FixedOffset};
use fukikae_api::{Api, Grade};

fn open(name: &str) -> Api {
    let d = std::env::temp_dir().join(format!("fukikae-reminder-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    Api::open(&d, None).unwrap()
}

fn save_a_word(api: &Api) -> i64 {
    let id = api.add_text("Bài", "庭が静かなんです。").unwrap();
    let line = api.study(id).unwrap().lines[0].id;
    api.save_word("庭", "にわ", "vườn", line, None).unwrap()
}

/// A wall clock time in Hà Nội, years after the word was saved.
fn at(day: u32, time: &str) -> DateTime<FixedOffset> {
    format!("2030-05-{day:02}T{time}:00+07:00").parse().unwrap()
}

#[test]
fn it_is_off_until_turned_on() {
    let api = open("off");
    save_a_word(&api);
    assert_eq!(api.reminder(at(1, "23:00")).unwrap(), None);
}

#[test]
fn it_comes_once_a_day_from_the_chosen_time() {
    let api = open("daily");
    save_a_word(&api);
    api.set_setting("reminder", "on").unwrap();
    api.set_setting("reminder_time", "06:30").unwrap();
    assert_eq!(api.reminder(at(1, "06:29")).unwrap(), None);
    assert_eq!(api.reminder(at(1, "06:30")).unwrap(), Some(1), "the learner's own clock counts, not UTC");
    assert_eq!(api.reminder(at(1, "06:31")).unwrap(), None);
    assert_eq!(api.reminder(at(1, "23:59")).unwrap(), None);
    assert_eq!(api.reminder(at(2, "00:10")).unwrap(), None);
    assert_eq!(api.reminder(at(2, "09:00")).unwrap(), Some(1), "a PC turned on later still reminds that day");
}

#[test]
fn nothing_due_means_no_reminder_and_does_not_use_up_the_day() {
    let api = open("due");
    api.set_setting("reminder", "on").unwrap();
    assert_eq!(api.reminder(at(1, "19:00")).unwrap(), None);
    let word = save_a_word(&api);
    assert_eq!(api.reminder(at(1, "20:00")).unwrap(), Some(1));
    api.grade(word, Grade::Easy, at(1, "20:05").to_utc()).unwrap();
    assert_eq!(api.reminder(at(2, "19:00")).unwrap(), None);
    assert_eq!(api.reminder(at(2, "19:00") + Duration::days(300)).unwrap(), Some(1));
}
