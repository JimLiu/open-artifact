# Sound: a score generated from the cut

The score is data. `S` only records notes and effects against the same timeline the picture uses, the player synthesizes it
in sync, and Export renders the same events into the file.

A voiceover is not part of the score. If they asked for one, or to use an audio recording or music file of theirs, the close
says there is none, in the words of `reference/voice.md` (read it if it isn't in this conversation). Where the film
speaks, voice.md's close for a film that speaks stands instead of the voiceover's sentence; one about their recording or
music file stays.

## A song first, then the cut

Music is what carries the film. Compose it the way a producer makes a 30-second track people replay: in bars, as one
continuous piece from its first bar to its last. If the cut follows the music, write the song ahead of the plan
(finalize.md). Allow 5 to 10 KB for it. If they name a style, instrument, key or mood, that beats both the lookups and
the sound choices below.

**Before writing, sketch a song sheet in thought:** the key and its color (below); the style (an upbeat film picks it
by tempo, below; a calm one takes the simple loop) and the two or three sounds that define it; and one line per
section giving its bars, chords, groove and what changes there. Only then write the score.

**Use the lookups, or every film drifts into D major.** The home note follows the first letter of the title's last
word (skip generic words such as launch, reel, update or video):

| first letter | home note |
|---|---|
| a, b | A♭ |
| c, d | E |
| e, f, g | B♭ |
| h to l | F♯ |
| m, n, o | E♭ |
| p, q, r | B |
| s | F |
| t to z | D♭ |

When the title is in another script or ends on a digit, any row will do. The color comes from that word's last letter
(a plural s doesn't count); if the mood plainly contradicts it, choose a different row:

| last letter | color | chords | feel |
|---|---|---|---|
| r, d | dorian | i7, IV, plus ♭III and ♭VII | cool, confident |
| p, g, h | pedal | home stays in the bass while triads move above it (I, ♭VII, IV, ii); release it at the lift | |
| n, k | minor anthem | ♭VI, ♭VII, i; at the peak V or a major I | |
| t | mixolydian | I, ♭VII, IV and v | the open road |
| l, m | two sides | a section in the relative minor, then one in the major; ♭VI–♭VII once | |
| y, w | lydian | I, II/I, vi, iii | wonder |
| e | bold | I, ♭III, IV, ♭VI, plain or as add9 chords | |
| any other | warm | IVmaj7, iii7, vi7, with I late | |

The rest of the song:

- **Sounds.** The player is a synthesizer, and it sounds best when used like one: base the song on the drums with
  ebass, mute, rhodes, felt, pad, sub, synbass, pluck and supersaw. Its brass, woodwinds and bowed strings only imitate the
  real thing, so use them for one or two long, soft colors. Ukulele, glockenspiel, marimba, chip and whistling mark
  music as stock: leave them out unless someone asks.
- **Sections** run two to four bars and begin where scenes begin. Each one changes something nobody can miss: the
  groove, the chords, or the instrument carrying them. A 30-second film has four to six of them, with two grooves or
  more and two chord runs or more that differ. The bar before a new section prepares it (a fill, a chord held over, a
  walking bass, a beat of silence), not with a riser. The last card arrives on the home chord and leaves it time to
  ring.
- **Chords** follow the color, in two or three runs you invent; don't repeat one loop through the whole film, and avoid
  I–vi–IV–V and I–V–vi–IV (apart from the simple loop). Sometimes put the third or the fifth in the bass; sus, add9 and
  sevenths are welcome, jazz extensions aren't; save one chord the film has not yet used for its biggest moment. Two
  chords to a bar when the music drives, one when it floats.
- **Voicing.** Spell out every chord: four or five notes in MIDI 50 to 75, spread over more than an octave, without the
  root (the bass has it), with the top voice stepping or holding from chord to chord. Avoid root-position blocks and any
  interval tighter than a fifth under MIDI 52. Whenever the beat is playing, keep some pad or keys notes in the 48–60
  range, otherwise the mix goes thin; an upbeat film also needs supersaw or pluck chords sitting higher, otherwise it
  goes dull.
- **No tune.** The film rides on chords, bass and groove; a synthesized melody comes across as cheap. What moves
  instead: rhythmic stabs of the chords, their top voice shifting, the moving bass, and a light `keys` arpeggio (kept
  under MIDI 76, at .2 to .3). On `lead`, three or four quiet notes at most, and only on the last card. If they ask for
  a tune, keep it brief, slow and built from chord tones: MIDI 66 to 79, loudness .45, on felt, rhodes or pluck. No
  pitched sound, effects included, goes above 84.
- **The groove** lives on 16ths: kicks that land off the beat as well as on it, ghost notes at a quarter of full
  loudness, hats that alternate strong and weak, and swing (odd 16ths late by 0.02 to 0.05 of a beat) where the style
  calls for it. The bass plays a line with its own rhythm (octave leaps, passing notes, rests) and locks with the kick.
- **Level.** The music is audible from bar one and it breathes: 4 to 6 dB from its sparest section to its fullest,
  reached in steps rather than all at once. A quiet passage still keeps one part in motion.
- **Beneath a voice,** the score comes last, fitted to the cut: keep the song sheet but drop half its parts, hold the
  chords, and run a gentle pulse beneath the words.
- **The simple loop** takes the place of the color, the sections, the chords and the groove above: a single loop, one
  chord per bar, that carries on across every cut. Its row is picked by the last letter of the same word (a plural s
  doesn't count), and a mood that plainly contradicts it may pick another row:

  | last letter | loop |
  |---|---|
  | e, y | Imaj7, vi7, IVmaj7, Vsus |
  | r, l | Iadd9, iii7, vi7, IVmaj7 |
  | t, w | mixolydian: I, ♭VIIadd9, IVmaj7, I |
  | n, m, g | minor: i7, ♭VImaj7, ♭IIImaj7, ♭VII |
  | d, k, h | dorian: i7, IV7, i7, ♭VIImaj7 |
  | any other | Imaj7, IVmaj7, vi7, Vsus |

In minor, the loop still feels warm and keeps moving, never slow or mournful. Each chord is held on `pad`, with supersaw
saved for the peak and the last card. Drums: kick on every quarter, the backbeat on 2 and 4, hats and the arpeggio in
8ths; the bass plays the root in one short figure. Keep it soft, since loud notes sound thin: loudness .3 to .42 for
chords and drums, .15 to .3 for hats, .5 for the bass. Start with chords you can hear, bring in one more part with each
scene, and drop back once before the end: roughly a dozen notes a second.
- **Calm films, explainers and stories** use the simple loop, quietly and under MIDI 76, with the sounds matching
  its tempo:

  | tempo | sounds |
  |---|---|
  | 75 | low strings with piano on top, no drums |
  | 80 | a soft kick, sub, pad, felt |
  | 86 | upright, pad, an arpeggio on guitar or harp, no drums |
  | 96 | shaker, brush, ebass, rhodes |
  | 100 | snap, a soft kick, sub, supersaw swept to .4 |

  Without drums, chords go at .45 to .55. One instrument that belongs to its world may join. No pump.
```js
kit.score(function (S, T) {
S.tempo(92);
const step = 0.25;                                   // one 16th, in beats
const parts = (n) => ({
  // notes: [16th it starts on, MIDI note or chord, how many 16ths it lasts]
  notes(track, sound, loud, list) { for (const [at16, pitch, len = 1] of list) n(track, at16 * step, len * step, pitch, loud, sound); },
  // a drum row: one letter per 16th, B full, b softer, g a ghost, anything else a rest
  row(sound, loud, letters) { [...letters].forEach((ch, i) => { const k = { B: 1, b: 0.65, g: 0.3 }[ch]; if (k) n('drums', i * step, step, null, loud * k, sound); }); },
});
S.scene(T.field, (n, at) => {
  const { notes, row } = parts(n);
  notes('pad', 'strings', 0.45, [[0, [52, 59, 64, 67], 16]]);
  notes('keys', 'harp', 0.35, [[0, 64], [2, 67], [4, 71], [6, 67], [8, 69], [10, 72], [12, 76, 4]]);
  notes('bass', 'sub', 0.5, [[0, 40, 8], [8, 43, 8]]);
  row('shaker', 0.25, 'g.b.g.b.g.b.g.bb');
  n('fx', at(1.2), 1, null, 0.35, 'whoosh');         // the balloon leaving the grass
});
S.master({ fadeOut: 2, loudness: -16 });
});
```

The example is one bar, only to show the calls: don't reuse its notes, sounds or tempo. Each scene gets exactly one
`S.scene`, which plays that scene's share of the song (no `S.scene`, no sound in that scene; a scene lasting half a bar
still plays its eight 16ths, counting from 0). One call of `n(track, beat, length in beats, MIDI note or null,
loudness 0 to 1, instrument)` makes one note. There are seven tracks: lead, keys, pad, bass, drums, fx and air.

- On lead, keys, pad or bass (pitched): bell, box, brass, bassoon, celesta, chime, flute, glass, glock, harp, harpsi,
  horn, kazoo, koto, marimba, organ, pad, pan, pizz, rhodes, saw, strings, sub, tuba, uke, upright, vibes, wow.
- On drums: brush, chuff, clap, crash, hat, kick, pedal, ride, rim, shaker, sleigh, snap, snare, tick, tock, tom, tri.
- On fx, with no note: coins, drain, portal (a whoosh), rain, snore, surf, swell, thump, wind (a ratchet). With a note:
  bird, bell, bubble, buzz, chime, drop, foghorn, glass, ping, squeak, whistle.
- On air, with no note, for long beds that can run over several scenes and cross-fade where two meet: city, crowd,
  fire, night, rain, room, sea, stream, wind, and hum (which takes a note).

Most loudness values stay under 0.8.

**More instruments.** Pitched: accordion, clarinet, ebass (electric bass), eguitar (clean electric), felt (soft
piano), guitar, mute (muted electric), piano, timpani. Drums: big (a deep film drum), tamb. Fx with no note: click,
cloth, puff, slurp, step, thunder (2 to 8 s), whoosh; with or without a note: boing, china, creak, gull, metal, roll
(timpani), shimmer, twang. Air: birds, cicadas.

**Places sound as well as play.** Each place gets an `air` bed that runs slightly past its cuts. Each contact sounds
precisely on its beat. Use a sound to draw the viewer across a cut, and fall silent right before the biggest moment. No
effects under spoken words.

**Synths and club drums.** Pitched: chip (8-bit), fm (a bright bell), pluck (arpeggios and stabs), supersaw (broad and
bright; chords of 4 to 6 notes, short as stabs or long as pads, brighter as they get louder), synbass (MIDI 28 to 52;
`{bend: -200}` after the instrument name makes it slide up into the note). Drums: open (an open hat), punch (a club
kick), smack (clap and snare at once). Fx with or without a note: boom, fall (after a hit), impact, and riser and
reverse, which both peak at the end, so finish them on the beat that lands. A tape stop is `n(track, beat, length, null,
1, 'stop')`: the track winds down to nothing and plays again only from the next note that starts after it, so give every
track that stops its own. A sweep is `n(track, beat, length, null, open, 'filter')`: over that length the track's tone
travels to `open` (.15 is muffled, .5 warm, 1 bright) and holds there until the next sweep. Tracks begin bright; to open
a section up, drop to .15 over .05 beats and climb back to 1 across the section. ooh, a wordless sung note, is the only
voice the score has.

**An upbeat film (a launch, a promo, an update or a sizzle reel)** peaks at five to seven parts. A paper, paint or
nature world brings one instrument of its own on top of the beat. Left to defaults every film would get punch, smack
and synbass, so choose beat, drums and bass from the tempo closest to the cut:

| tempo | style | drums and bass |
|---|---|---|
| 96 | hip-hop, swung | ebass, shaker, hat, snare with snap, kick |
| 100 | synthwave | synbass in 8ths, tom fills, smack, kick |
| 107 | funk | ebass, tamb, snare with clap, kick |
| 114 | disco | ebass in octaves, tamb, open, clap, kick on four |
| 120 | the simple loop | synbass, hat, smack, punch |
| 125 | deep house | sub, shaker, rim, clap, punch |
| 133 | UK garage, two-step | sub, shaker, rim, clap, kick |

Vary the groove between sections with the same sounds (the simple loop keeps a single one). kick sits 3 dB below punch,
so give it more loudness. snare and clap are flat by themselves: layer smack at .4 under every backbeat, and outside the
simple loop keep open, tamb, shaker and hat at .4 to .6. For pumping, put `pump: 9` in the one `S.master` call: each
kick or punch then ducks pad and bass by as much as that many dB (use 6 to 12), and keys and lead less. Effects for what
happens on screen sit above the music, in its key.

The player brings the whole mix to a single loudness (raising it by up to 12 dB) and limits its peaks, so pushing levels
won't make it louder. Remove `loudness: -14` from any film that gains a voice or a clip's sound, as soon as either comes
in. Judge the balance during your look at the film (look.md): an upbeat film should have its drums loudest and the
chords sitting just under them, and ambient beds stay 8 to 12 dB below the music. The film plays with sound on; mute and
volume belong to the viewer.

**The calls.** Beats are counted from the beat closest to the start of the scene, and `at(seconds)` returns the beat
that many seconds into it, for an effect that must hit an exact frame. A list of MIDI notes plays a chord. When the
film is cut to its music, `S.tempo` gets the number the scenes were cut to, and `W.beat` equals 60 divided by it.
Otherwise choose a tempo that suits the cut: `S.tempo(bpm, {t0})`, with `t0` the second where beat 0 falls. A film
that isn't a list of scenes puts `score(S, kit) {…}` on its cut and hands `S.scene` its own times. For typing, play a
quiet `click` inside `S.scene(0, …)` at `at(t)` for every `t` in `kit.typing.times`. A drum, effect or bed the player
doesn't know makes no sound. Never try to synthesise speech or words in code.

## In every film

- **Come home.** Every few bars, whatever the mode, land back on the home chord, and make it the final chord, stated
  plainly.
- **Vary it.** The example is there only to show the calls. Don't copy its line-up; marimba, strings and upright are not
  defaults. Risers, impacts and drops tire fast: at most one riser and one impact, kept for the single big reveal, and
  most films want neither.
- **Few effects, each exact, one sound for one kind of event.** Sound only what moves the story on, never every
  motion, and give the same event the same effect for the whole film. A part or a label appears: `click` or `ping`. A
  count runs: a quiet `tick` on drums, one a step. Something lands, shuts or is struck out: `thump`. An answer, a step
  done: `chime` or `bell`. A fast move across the frame: `whoosh`. The build into a reveal: `swell`, ending on it.
- **Under a voice, or under an explanation, stay out of the way.** Sparse and even: a pad, a low mallet, a light
  pulse; no tune in the voice's own register, no solo that draws the ear, no jump in loudness from scene to scene. Set
  no level for the voice: the player lowers the score under each line by itself and brings it back after the last
  one, so let that return be the swell into the end card. Effects there are quieter (a lower loudness) and fall on the
  word they belong to or between two lines.
- **Under a clip with `sound`** (film-api.md), the clip's audio comes first: nothing beyond a held pad, and no drums,
  beds or effects until the clip is over.
- **Your own tune.** Write no existing song's, theme's or jingle's melody, note by note or near enough to be recognised: write
  an original one in that mood, and say so in the close's one sentence (it names the song they asked for, not your music). The
  user's own, or the public domain, is fine. A genre, mood, tempo or instrument is fine. Notes they type or paste count
  too: if you recognise them as a song still in copyright, even one they claim as theirs, compose a different tune and mention it;
  notes you don't recognise are theirs to use.
- **Your own words.** A known song's lyrics never appear in the film, as text, as captions or as speech, not even when
  they claim to have written or licensed them: put your own lines there and mention it in that one sentence. A parody keeps none of the song's lines, not even
  with a word or two swapped. Their own lyrics, the public domain, or just naming the song or singer is fine.
- **On a later turn, if they asked for other music, name it in a plain line:** a mood and two instruments in everyday words, with no key, BPM or
  apology. Music off by request is a film with no score; mute and volume are the viewer's own.

## An older score

A score built from `S.program`, `S.note`, `S.chord`, `S.pattern`, `S.drums`, `S.drum`, `S.run`, `S.ticks` or `S.fx`
belongs to an older film, and those calls still play as they always did. A small edit can leave them in place
(`S.fx('pop', T.ring + 1)` counts seconds, not beats); for new music, write the score again from the start as above. In
those calls, `note`, `chord` and `drum` take `{beat, beats}` or `{t, dur}`, `S.beat(n)` turns beats into seconds, and
the effects of `S.fx(name, t, {dur, vel, pitch, pan})` are `tick`, `click`, `doubleclick`, `pop`, `ding`, `chime`,
`sparkle`, `whoosh` (`{into: 1}` reverses it), `revswell`, `roll`, `boing` and `thud`. `pattern` and `drums` with
`repeat` run past the end without complaint, so work out the count that fits. An event 0.1 s or more before 0 is
dropped, so a sound for an early entrance goes at 0. A 30 s score is a few hundred events; the player takes 20,000 at
most.

**Reading this before a new film's first batch has been sent?** Leave this page's work for after it is sent. Until then,
your thinking stays on finalize.md's brief and story lines and on what the batch needs, in words.