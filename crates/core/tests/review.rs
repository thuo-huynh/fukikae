use chrono::{Duration, TimeZone, Utc};
use fukikae_core::review::{pick_due, CardState, Grade, Scheduler, DAILY_REVIEW_CAP};

#[test]
fn a_new_card_comes_back_later_the_easier_it_was() {
    let s = Scheduler::new();
    let now = Utc.with_ymd_and_hms(2026, 12, 15, 9, 0, 0).unwrap();
    let new = CardState::new(now);
    let due = |g| s.grade(&new, g, now).due;
    assert!(due(Grade::Again) < due(Grade::Good));
    assert!(due(Grade::Good) < due(Grade::Easy));
    assert!(due(Grade::Again) > now);
    // Easy on a new card lands days out, not minutes.
    assert!(due(Grade::Easy) - now >= Duration::days(1));
}

#[test]
fn due_cards_come_oldest_first_and_stop_at_the_daily_cap() {
    let now = Utc.with_ymd_and_hms(2026, 12, 15, 9, 0, 0).unwrap();
    let cards = vec![
        (1, now - Duration::hours(1)),
        (2, now + Duration::hours(1)), // not due yet
        (3, now - Duration::days(3)),
        (4, now),
    ];
    assert_eq!(pick_due(&cards, now, 0), vec![3, 1, 4]);
    assert_eq!(pick_due(&cards, now, DAILY_REVIEW_CAP - 1), vec![3]);
    assert_eq!(pick_due(&cards, now, DAILY_REVIEW_CAP), Vec::<i64>::new());
}
