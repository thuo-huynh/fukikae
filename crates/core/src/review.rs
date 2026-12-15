//! Card scheduling with FSRS (desired retention 0.9) and the daily review queue.
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

/// Most reviews shown in one day, so a few days off don't bury the learner.
pub const DAILY_REVIEW_CAP: usize = 200;
pub const DESIRED_RETENTION: f64 = 0.9;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Grade {
    Again,
    Hard,
    Good,
    Easy,
}

impl Grade {
    fn rating(self) -> fsrs::Rating {
        match self {
            Grade::Again => fsrs::Rating::Again,
            Grade::Hard => fsrs::Rating::Hard,
            Grade::Good => fsrs::Rating::Good,
            Grade::Easy => fsrs::Rating::Easy,
        }
    }
}

/// Scheduling state of one Card, stored as JSON.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CardState {
    pub due: DateTime<Utc>,
    fsrs: fsrs::Card,
}

impl CardState {
    pub fn new(now: DateTime<Utc>) -> Self {
        let mut card = fsrs::Card::new();
        card.due = now;
        CardState { due: now, fsrs: card }
    }
}

pub struct Scheduler {
    fsrs: fsrs::FSRS,
}

impl Default for Scheduler {
    fn default() -> Self {
        Self::new()
    }
}

impl Scheduler {
    pub fn new() -> Self {
        let params = fsrs::Parameters {
            request_retention: DESIRED_RETENTION,
            enable_fuzz: false,
            ..Default::default()
        };
        Scheduler { fsrs: fsrs::FSRS::new(params) }
    }

    pub fn grade(&self, state: &CardState, grade: Grade, now: DateTime<Utc>) -> CardState {
        let next = self.fsrs.next(state.fsrs.clone(), now, grade.rating()).card;
        CardState { due: next.due, fsrs: next }
    }
}

/// Ids of Cards to review now: due ones, oldest first, up to what is left of today's cap.
pub fn pick_due(cards: &[(i64, DateTime<Utc>)], now: DateTime<Utc>, reviewed_today: usize) -> Vec<i64> {
    let left = DAILY_REVIEW_CAP.saturating_sub(reviewed_today);
    let mut due: Vec<_> = cards.iter().filter(|(_, d)| *d <= now).collect();
    due.sort_by_key(|(id, d)| (*d, *id));
    due.into_iter().take(left).map(|(id, _)| *id).collect()
}
