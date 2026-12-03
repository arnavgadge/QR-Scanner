"""The text of every synthetic line: unique, random within the engraving pattern, balanced so that
every allowed character appears often in every position, and split into train/validation by
unique string (no string in both).

Serial (13): 2 digits + "W" + 2 letters + 5 digits + 1 letter + 2-digit year (mostly "26").
Second line: 8 or 12 digits, or (round 3) "WP" + the year + 6 digits, as on the newer plates.
"""
from __future__ import annotations

import random
import hashlib
from dataclasses import dataclass

DIGITS = "0123456789"
LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
CHARSET = DIGITS + LETTERS

# Position classes of the serial, e.g. "DDWLLDDDDDLYY" (Y = year digits).
SERIAL_PATTERN = "DDWLLDDDDDLYY"
YEAR = "26"
OTHER_YEAR_SHARE = 0.15

# Example strings quoted in the task brief (real serials from client plates, and answers of the
# real photos): never generated. Kept as SHA-256 fingerprints so the serials themselves are not in
# the repository.
EXCLUDED_SHA256 = {
    "2d32073d9d2e151e1a9bd17a67a62e5408aa0d0ed82dd35437c02aa4a4d6c840",
    "34adb6cc61954c7c4bd10f4636aaeae25cb08999481153788b2e7dbae68881b8",
    "56c6f6fb425a4109c55e61a115945713bbd0347f6bf293efa5747e9c8c386724",
    "d86dd2f97ae316f42e6b4a095ee5ab9271d21b805954d2c770b085a4619d414b",
    "e2b9b4e7a06b6fee067107d38f1180bc351dfd4877b8efc84d40d720f9eedb92",
    # round 3: answers of the real test photos (serials and second lines)
    "0485cf6c7f39880309b42dc808fb12e2729c10df88c2e2d59756397a58fdd3c2",
    "131bf3a67e20a4826eb6ab0e7aa583c37afb74e3b00a7ce7d4545cd38305c8d4",
    "13374406c32000978cf6b37fb28812433c0880ce2179c20e06ad5633ce11ae28",
    "1d3983a5be1498ce05d132436d9b653009d750606bb1065950083d0c0c8acaba",
    "1e8e43ec1039fb5ffd5ed64efe45381b63c0c2bf79810cc9036e5f9be0647d69",
    "201b9ceb01fa2933649066ec4cfe31e11f8886bd2279793ee8e3145ea430b361",
    "21084be3d79fc701b9083cea9a0be5384adda5e13b82ccb47e35485291094a4e",
    "2386088f6f78d47db1c630c81d5fd5dc48f87507e26a814a0d8730fcb2849f34",
    "2cad6162646a706fd721ffe59c0af332037b4f6ec463f9ca6fb7dfa92ae6e2e1",
    "2dab5426e9a26ca26cd47a6e969dbdad8578b8ef73440b0dbb5a628c111057a6",
    "2e3aad0314bbf38ec6fd8f6d89cc8a01de34190acda7c7009352a7d77b09529d",
    "2eed26cf70adbadab25040de8162b7f95d60c7ff79fc74612f6f7488e63c09ae",
    "307450712c05862d51c9b8d6a5b52981ca0d51856b43ad24a4eed8871eb26a49",
    "347f048ee9df14cfb0bfb9c631439db438ff0d4f89ca3ba5109494e04b62eef9",
    "3b1bade3c65be8476eb3a78f5618401c860e43c32e700a2bb28bf42ba04a935a",
    "3bcab5b4b97bcd802c0d0d3b3233b0bd5fae124bcf0701bc1f8397fe757ca3b7",
    "409ca1341a20eee7ab410c93393fe553ac7bd140a8e7a6329e327300743bb9f7",
    "4210cae6657a8b1f064960880ebf48dcae0c2f4aa94330834503fc5f3cbd1986",
    "42e9bf6796b63f245c0dbbe42891cd82e5a44a93b74f380a573caddad838cd2f",
    "48c8885784bce5db3fa1e5d0c765bd923dcb5d1e7f2c552615ffd9ca9895d9f8",
    "4c2f595d45b2d7b4c1e2a2fcb01c421cc616d12ffaae826fcb2bb5a12656f69f",
    "57f45a6b054c79503cc1a93a2be1555f1ca88862e71dee94a9a6ccca265c6fd3",
    "5b07a76c385e78d1861153861513f2d7325fd18cc976b883cb18918ba4a03005",
    "623dce7c5cf1cf1e76b5fd8e8769f15f3c6543c1f87be941cb1928913ed147e3",
    "65aa559328d72ae10be541f6c3678eae7ba9e6f0fcb488f5abb42e332783db53",
    "6a91f49f82a2bad50c370c2c42caea086025f5c74a8459e8aaeaa498a84f6899",
    "6b9368d7e2af7b5b04657f0a81f2b5a5638b3d22f56f6b68fd7e184fc8d80006",
    "70f5e58be49dd5193be88f21da4ba6980b35057b005030321a3cbe00358c78c0",
    "738346365498fbd4bca32aa2dfe432a942d19d5d929dd1380fde6feb35e632a6",
    "78170bf8d830a7742d9edb3f3fdab37583ac18ee8f8992d9e87a3ab61f164da0",
    "79431917c57444e018d2b0c5c1361fcb917257fbbe43943335a079339d75e95e",
    "819b12b8aec0dd9f5451fd1ed7bfd0762570fbd4dc993a9279f048d16961ee0c",
    "8825f792ba568ca98fc366affd55af389e6a6c607a1d72b0eeee5bf2497eedac",
    "8859fc43ac21ff713ef3a0f4860458865ba32fc63865272c988c3738fb8c7642",
    "89b1eb5a05b7fa06e6258501daefe51af04243be05073da9e4cb884cb3bd3f30",
    "8b6ce72e06a4a814c60542b258fa6e3e8633c937a6ead5a0797a6841ae1a18b3",
    "8f20cb702d797f508e6bb9c427883f442abaca265592104ddcd132bdd5708af8",
    "93d8271de4a9af776990859800ea1f3a4ab70242686997227a9f2af9727d1ac2",
    "a0fa13af6c60c5a6b8ffe3a3b8df5b928c7e31e2a2c7c0decd6ced593da272aa",
    "a13becf998a313186e40d0b0045fb4d32da901c65bc9d437029fdaa3c00c32ed",
    "a1dddf63676f0b69306867279431f6d873337840df8a6fc9fd61b3a413e7b915",
    "ae4dd0a9731fb595b1aae0e6185db28acafeb1ab77e03f22b927b217975241e4",
    "afcd672d343e138fd0e4e91e4809d0ba9e56b570743d545fe9140e2f3345843c",
    "b18d9e5eab717738e8cb2e8933715720fb5c9fc3db1afdc72d2cf5488c356419",
    "b2419000f66744c61828e10cc3d026968ff1484cba57454281bafc2e26e6dc6b",
    "b5ae37a77e3ab4b9577b68fcb2f3f65b6731e86924c80059434975684bc63198",
    "bab7a6660aae87e57066653de8aa98e00921470ff1564b768e2de7986dd3f79a",
    "bac3726229daf25c46e23f7b36bfff3d9a494ca040bf4675e0d67fe4e539a3b9",
    "bdfb48b5fb4c494257e2efa3454d383259283d41e4675abc47bdd97e3e702601",
    "bf525b57fdb7ba85a0f56177a032c0765ddb41aa049649c0cfea0fb258f32f9e",
    "bfc68d9ebdf4f14aeb74afd029cbe895caa1ef9feabbf5d87f693aeab6543e3f",
    "c16f33e81fd3178cf557a65f40ad6e41834a7fd01827b2bc744ee0f8d6d5cd58",
    "c52c661fa13d7ce38332c9024d7e709b03755d367d4f8336497babaf761d2317",
    "ca80b1982b0b91ac3c732103435e986ae099ce4b1b311d25de410e43a68f7476",
    "cbdaff739a75bdc9f8f2bc6676f6428dfaf87b54cbf3bb74432ac89367fb5be0",
    "d40da6bfb1d5a93bd271ed56a6d297d72e3b45ed849d13dd7ee40cc58ca3ec3b",
    "d485bd7e8bd9bc2e5968b6ec923592541ebc7040d4a460933ff13c58dcf2b04b",
    "d894d6b5aeeb50251c301efc2ae3fb2605f165fb242f2c88dbb420a5b35de7ef",
    "db84d3c8eedff8db66aa657914882619d2893905b10c5962ec7b0900c4c48858",
    "dcc5e3e9290944c112ab764fd62ddb05aded0af57e18a863d0cfb747a6f4dd50",
    "e10312c7e9ec96fd67cac00e2849819ed8881576d8ccf676cf2218c59c6ceb16",
    "e9705086002c75175bdcde77ef054f2f1a6a7e3fd542937b8401c03e4d0bf750",
    "e9f47e0d42b7a69798e55689c0c4d1e65e1f767df3363bcaefc4028ba273d5e1",
    "ea7c5f4980211bd27e8265af2eb5a19bd318f6856dd7b527016e4ee570c25b2e",
    "f1d2e06a0578b048523e45421352b84a304a8c127c45e04cf9ef0a0ab84304de",
    "f21d5a37a46aad6e998ef8646cdd0eef7de42015406e2947489d61f30a08d25c",
}


def excluded(text: str) -> bool:
    return hashlib.sha256(text.encode()).hexdigest() in EXCLUDED_SHA256


@dataclass(frozen=True)
class Line:
    text: str
    kind: str  # "serial" | "num8" | "num12" | "wp" | "conf_*" (0/3/5/6/8/9 look-alike practice)


def _balanced_column(alphabet: str, n: int, rng: random.Random) -> list[str]:
    """n characters where each one of `alphabet` appears equally often (±1), shuffled."""
    col = [alphabet[i % len(alphabet)] for i in range(n)]
    rng.shuffle(col)
    return col


def _unique(build, n: int, rng: random.Random, taken: set[str]) -> list[str]:
    """Builds n strings column-balanced; duplicates (rare) are re-drawn one position at a time."""
    out = build(n)
    seen: set[str] = set()
    for i, s in enumerate(out):
        while s in seen or s in taken or excluded(s):
            s = build(1, single=True)[0]
        seen.add(s)
        out[i] = s
    return out


def serials(n: int, rng: random.Random, taken: set[str]) -> list[str]:
    def build(k: int, single: bool = False) -> list[str]:
        cols = []
        n_other = round(k * OTHER_YEAR_SHARE) if not single else int(rng.random() < OTHER_YEAR_SHARE)
        # Other years: every 2-digit year except "26", spread evenly.
        others = [f"{y:02d}" for y in range(100) if f"{y:02d}" != YEAR]
        other_years = [others[i % len(others)] for i in range(n_other)]
        rng.shuffle(other_years)
        years = other_years + [YEAR] * (k - n_other)
        rng.shuffle(years)
        for cls in SERIAL_PATTERN[:-2]:
            if cls == "D":
                cols.append(_balanced_column(DIGITS, k, rng) if not single else [rng.choice(DIGITS)])
            elif cls == "L":
                cols.append(_balanced_column(LETTERS, k, rng) if not single else [rng.choice(LETTERS)])
            else:
                cols.append([cls] * k)
        return ["".join(c[i] for c in cols) + years[i] for i in range(k)]

    return _unique(build, n, rng, taken)


def digit_lines(n: int, length: int, rng: random.Random, taken: set[str]) -> list[str]:
    def build(k: int, single: bool = False) -> list[str]:
        cols = [
            _balanced_column(DIGITS, k, rng) if not single else [rng.choice(DIGITS)]
            for _ in range(length)
        ]
        return ["".join(c[i] for c in cols) for i in range(k)]

    return _unique(build, n, rng, taken)


# Round 2: practice lines where most digits are the look-alikes 0 (slashed), 6, 8, 9.
# Round 3 adds 3 and 5, which the model kept taking for each other on the real plates.
CONFUSABLE = "035689"
CONFUSABLE_SHARE = 0.75


def _conf_digit(rng: random.Random) -> str:
    return rng.choice(CONFUSABLE) if rng.random() < CONFUSABLE_SHARE else rng.choice(DIGITS)


WP_PREFIX = "WP"


def wp_lines(n: int, rng: random.Random, taken: set[str]) -> list[str]:
    """Second lines of the newer plates: "WP" + the year + 6 digits, e.g. WP26011015."""

    def build(k: int, single: bool = False) -> list[str]:
        cols = [
            _balanced_column(DIGITS, k, rng) if not single else [rng.choice(DIGITS)]
            for _ in range(6)
        ]
        return [WP_PREFIX + YEAR + "".join(c[i] for c in cols) for i in range(k)]

    return _unique(build, n, rng, taken)


def confusable_wp_lines(n: int, rng: random.Random, taken: set[str]) -> list[str]:
    out: list[str] = []
    seen = set(taken)
    while len(out) < n:
        t = WP_PREFIX + YEAR + "".join(_conf_digit(rng) for _ in range(6))
        if t not in seen and not excluded(t):
            seen.add(t)
            out.append(t)
    return out


def confusable_serials(n: int, rng: random.Random, taken: set[str]) -> list[str]:
    out: list[str] = []
    seen = set(taken)
    while len(out) < n:
        body = "".join(
            _conf_digit(rng) if c == "D" else rng.choice(LETTERS) if c == "L" else "W"
            for c in SERIAL_PATTERN[:-2]
        )
        year = YEAR if rng.random() >= OTHER_YEAR_SHARE else _conf_digit(rng) + _conf_digit(rng)
        t = body + year
        if t not in seen and not excluded(t):
            seen.add(t)
            out.append(t)
    return out


def confusable_digit_lines(n: int, rng: random.Random, taken: set[str]) -> list[str]:
    out: list[str] = []
    seen = set(taken)
    while len(out) < n:
        t = "".join(_conf_digit(rng) for _ in range(8 if len(out) % 2 == 0 else 12))
        if t not in seen and not excluded(t):
            seen.add(t)
            out.append(t)
    return out


def make_split(seed: int, n_serial: int, n_num8: int, n_num12: int, val_share: float,
               n_conf_serial: int = 0, n_conf_num: int = 0, n_wp: int = 0, n_conf_wp: int = 0):
    """Returns (train, val) lists of Line; stratified by kind; no string in both."""
    rng = random.Random(seed)
    taken: set[str] = set()
    groups: dict[str, list[str]] = {}
    for kind, make in (
        ("serial", lambda: serials(n_serial, rng, taken)),
        ("num8", lambda: digit_lines(n_num8, 8, rng, taken)),
        ("num12", lambda: digit_lines(n_num12, 12, rng, taken)),
        ("conf_serial", lambda: confusable_serials(n_conf_serial, rng, taken)),
        ("conf_num", lambda: confusable_digit_lines(n_conf_num, rng, taken)),
        ("wp", lambda: wp_lines(n_wp, rng, taken)),
        ("conf_wp", lambda: confusable_wp_lines(n_conf_wp, rng, taken)),
    ):
        groups[kind] = make()
        taken.update(groups[kind])
    train: list[Line] = []
    val: list[Line] = []
    for kind, texts in groups.items():
        texts = sorted(texts)
        rng.shuffle(texts)
        n_val = round(len(texts) * val_share)
        val += [Line(t, kind) for t in texts[:n_val]]
        train += [Line(t, kind) for t in texts[n_val:]]
    assert not {line.text for line in train} & {line.text for line in val}
    return train, val
