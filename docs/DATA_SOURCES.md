# Data sources

## Ramadi timetable

The supplied «الرمادي 2021» XLSX is approved for annual reuse in Asia/Baghdad. It has one worksheet, `ورقة1`, with a header and twelve consecutive 31-row month blocks. Its SHA-256 is `dbb561317042916866c74715c42ec293e909d5e28e72edce6abdfeffc2f62ffd`. The source XLSX is kept outside the public bundle and was read without modification.

The six columns are Fajr, sunrise, Dhuhr, Asr, Maghrib and Isha. The workbook uses `h:mm` Excel values. The first three columns retain their clock values, including Dhuhr values around noon. Asr, Maghrib and Isha use afternoon hours written as 1–12-style clock values, so extraction adds 12 hours to those columns. Values are stored as integer minutes after local midnight, keyed by `MM-DD`. Extraction verified the row sequence, cell types, formatting precision, strict daily ordering and complete coverage of 365 dates (2,190 event values). Adjacent changes did not exceed three minutes per event.

Seven trailing rows duplicate each month’s last valid date. The row labelled February 29 is identical to February 28, as are February 30 and 31. Since 2021 was not a leap year, all three are treated as padding. The app defaults to leaving February 29 without times and offers an explicit choice of February 28 or March 1 as a reference. It identifies the unset choice and avoids publishing a Witr end time if next Fajr is unavailable. All other available times are preserved.

To regenerate with Python and openpyxl 3.1.5:

```sh
python scripts/extract-ramadi.py /path/to/attached.xlsx
npx prettier --write src/data/ramadi.json
```

Minute offsets, Friday congregation time and Duha margins are personal settings. The source data never changes when these settings change.

## Azkar

The proposed https://github.com/wdalgrb/azkar-api repository was inspected at commit `6a48caeea05af6b9cb00297dd1d4a91270883500`. Its MIT notice, copyright 2021 Nawaf, is distributed at `public/sources/azkar-license.txt`. The downloaded `azkar.json` SHA-256 is `ea0d8daf5a3a0313ba676f187c0667daabe06b7e142124c27482f262c63fa698`.

The JSON has eight named groups. The selected groups sometimes contain arrays nested within the top-level group array. Each entry has `category`, `count`, `description`, `reference` and `content`. Counts are strings, sometimes zero-padded. The morning group includes a sentinel row with `stop`. Relevant reference fields are blank. Upstream merit descriptions were not adopted.

The versioned bundle `src/data/azkar.json` includes the following manually matched selections, using 1-based flattened indexes. References were checked against the Arabic narrations on Sunnah.com. An entry spoken once has a one-reading counter; this does not assert that the narration prohibits repetition.

| Group   | Verified upstream selections                                                                            |
| ------- | ------------------------------------------------------------------------------------------------------- |
| Morning | 2 al-Bukhari 6306, 6 Abu Dawud 5088, 7 Abu Dawud 5068, 9 Muslim 2726a, 23 Ibn Majah 925, 25 Muslim 2692 |
| Evening | 2 al-Bukhari 6306, 7 Abu Dawud 5088, 25 Muslim 2692                                                     |
| Bedtime | 4 al-Bukhari 6324, 5 Muslim 2715, 8–10 Muslim 2727a                                                     |

Two small transcriptions for the morning and evening Sayyid al-Istighfar were corrected against al-Bukhari 6306 by restoring a missing space in `أعوذ بك` and the missing `لك` before `بذنبي`. All selected references are displayed and clickable in the app. The bundle also uses the verbatim Tanzil verses for al-Ikhlas, al-Falaq and al-Nas (three rounds per Abu Dawud 5082 in the morning/evening and al-Bukhari 5017 at bedtime) and Ayat al-Kursi at bedtime (al-Bukhari 2311). The al-Bukhari 5017 bedtime reference also describes blowing into and wiping with the hands, and the counter represents a round of all three surahs.

All other numeric rows are flagged by flattened position under `review` and kept out of the counter until reviewed for full wording, context and repetitions. The morning sentinel is excluded as a structural element. The app displays the count of entries pending review. The original counter bundle contains 18 items across the three groups, including the Quran-derived entries. Secondary hadith references are links for users to consult; the application does not fetch their text at runtime.

Version 2 adds 13 counter entries. Morning adds Muslim 2723b and Abu Dawud 5074 and 5067. Evening adds Muslim 2723b, al-Tirmidhi 3391, Abu Dawud 5074 and 5067, and Muslim 2709a. Bedtime adds al-Bukhari 6320 and 6311, Muslim 2712, and Abu Dawud 5045 and 5067. The morning wording of Muslim 2723b applies the morning substitution indicated in the narration. The evening wording of al-Tirmidhi 3391 follows that narration's version. Each new entry uses a one-reading counter. For Abu Dawud 5045 the linked grading qualifies the three-repetition phrase, so the counter does not adopt it. Older daily records retain their original list; a user can expand the current day's list while keeping recorded counts.

The separate, offline Azkar library shows all 127 text entries across the eight upstream groups. It preserves the source strings and omits the structural sentinel, repetition counts, and merit descriptions. The library offers a separate personal daily tally, with no prescribed repetition count. These tallies are stored locally and are independent of verified counter progress. Regenerate it with `python scripts/extract-azkar-library.py /path/to/azkar.json`; the script verifies the pinned SHA-256.

## Quran

Verbatim Tanzil Project Uthmani text, version 1.1, is distributed at `public/sources/quran-uthmani.txt` with its embedded copyright and Creative Commons Attribution 3.0 and verbatim distribution terms intact. The reader attributes Tanzil and links to https://tanzil.net/. The text is not normalized, stripped of diacritics, rewritten or edited. Verse numbers rendered by the UI are separate from the original text.

- Downloaded from https://tanzil.net/pub/download/index.php?quranType=uthmani&outType=txt-2&agree=true. SHA-256 `bf4f57b968d03f4131c070b1e285da9be0e0a108a21c910e872801ca273312c8`.
- Metadata downloaded from https://tanzil.net/res/text/metadata/quran-data.xml. SHA-256 `8867c1d88191472adec9db694b3cd9f135b1a2ef580574d32cf888dcb22c5c7a`. Marked CC BY and copyright 2008–2009 Tanzil.info; the derived navigation index carries its attribution separately. Source license at https://tanzil.net/docs/text_license.
- `scripts/extract-quran-metadata.py` validates both hashes, all 6,236 ordered verse IDs, all 114 surahs, Al-Kahf's 110 verses and 604 Madani page boundaries. It emits only a navigation index, leaving the Quran file byte-identical. Run `python scripts/extract-quran-metadata.py /path/to/quran-data.xml` and format the generated JSON with Prettier.

## Font and date display

IBM Plex Sans Arabic is bundled through Fontsource under the SIL Open Font License. Amiri Quran, also bundled under the SIL Open Font License, renders Quranic diacritics. The packaged license is at `public/sources/amiri-quran-license.txt`. The foundation displays Gregorian and Umm al-Qura dates through browser Intl in the Baghdad timezone. The Hijri display is a calendar estimate. The adjustment and regional scheduling controls are planned for later phases.
