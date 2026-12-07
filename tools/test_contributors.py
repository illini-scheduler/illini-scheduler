from tools import contributors as co

TS = """export type Contributor = { login: string; name: string };

export const CONTRIBUTORS: Contributor[] = [
  { login: "ishaanmanoor", name: "Ishaan M." },
  { login: "claude", name: "Claude" },
];

export const CONTRIBUTORS_URL = "https://example.com";
"""


def test_read_and_write_round_trip() -> None:
    people = co.read_list(TS)
    assert people == [("ishaanmanoor", "Ishaan M."), ("claude", "Claude")]
    assert co.write_list(TS, people) == TS


def test_bots_are_left_out_and_commits_add_up_across_repositories() -> None:
    pages = [
        [
            {"login": "a", "contributions": 5, "type": "User"},
            {"login": "dependabot[bot]", "contributions": 9, "type": "Bot"},
        ],
        [{"login": "a", "contributions": 2, "type": "User"}, {"login": "b", "contributions": 3, "type": "User"}],
    ]
    assert co.commit_counts(pages) == {"a": 7, "b": 3}


def test_merge_keeps_names_adds_new_people_and_drops_nobody() -> None:
    old = [("Kamran", "Kamran S."), ("gone", "Left GitHub")]
    people = co.merge(old, {"kamran": 4, "new1": 10, "new2": 1}, {"new1": "New Person", "new2": ""})
    # most commits first; the old name and the old login's case stay; someone GitHub no longer lists stays, last
    assert people == [("new1", "New Person"), ("Kamran", "Kamran S."), ("new2", "new2"), ("gone", "Left GitHub")]


def test_a_name_with_a_quote_is_written_safely() -> None:
    out = co.write_list(TS, [("x", 'Jo "JJ" Smith')])
    assert '{ login: "x", name: "Jo \\"JJ\\" Smith" }' in out
    assert co.read_list(out) == [("x", 'Jo "JJ" Smith')]
