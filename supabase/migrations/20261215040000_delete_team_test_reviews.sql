-- Deletes every review posted before 2026-12-15 04:02 UTC (DECISIONS D170). They were the team's own, posted while the
-- review flow was being built, and some were saved by versions that kept a stale copy in the browser (D169); the
-- owner asked for all of them to go. Reports on them go too (review_reports cascades), and review_decisions keep their
-- rows with review_id set to null, as for any deleted review. A review posted after the cutoff is kept, so this is
-- safe to run late and does nothing on a fresh database.
delete from private.reviews where created_at < timestamptz '2026-12-15 04:02:00+00';
