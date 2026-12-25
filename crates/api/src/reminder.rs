//! When to remind the learner to review.
use chrono::{DateTime, FixedOffset, NaiveTime, Utc};

use crate::{Api, Result};

/// The day of the last reminder. Not one of the learner's choices, so not in the settings table.
const REMINDED: &str = "reminded_on";

impl Api {
    /// How many Cards to remind of right now: at most once a day, from the chosen time on, and only
    /// when some are due. Answering counts as having reminded.
    pub fn reminder(&self, now: DateTime<FixedOffset>) -> Result<Option<usize>> {
        if self.setting("reminder")? != "on" {
            return Ok(None);
        }
        let at = NaiveTime::parse_from_str(&self.setting("reminder_time")?, "%H:%M").expect("checked by the settings table");
        let today = now.date_naive().to_string();
        if now.time() < at || self.store.setting(REMINDED)?.is_some_and(|d| d == today) {
            return Ok(None);
        }
        let due = self.store.due_cards(now.with_timezone(&Utc), self.daily_cards()?)?.len();
        if due == 0 {
            return Ok(None);
        }
        self.store.set_setting(REMINDED, &today)?;
        Ok(Some(due))
    }
}
