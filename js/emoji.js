// Icon picker data: category → "emoji keywords" entries (keywords power the search box).
const raw = {
  'Arrows': `⬆️ up arrow|⬇️ down arrow|⏫ fast up double|⏬ fast down double|🔼 up triangle|🔽 down triangle|⤴️ curve up|⤵️ curve down|↗️ up right|↘️ down right|↖️ up left|↙️ down left|↕️ up down|🔃 cycle refresh|🔄 rotate reset|⏏️ eject|▶️ play|⏸️ pause|⏹️ stop square|⏮️ back start|⏭️ forward end|⏯️ play pause|🔁 repeat|🔀 shuffle|➡️ right|⬅️ left|🆙 up word`,
  'Bed & rest': `🛏️ bed|🛌 sleeping bed person|😴 sleep sleepy|💤 zzz sleep|🌙 moon night|🌛 moon face|🌜 moon|🌚 new moon|🌝 full moon|⭐ star|🌟 glowing star|✨ sparkles|🌠 shooting star|🌌 milky way night|🛋️ couch sofa lounge|🪑 chair|🧸 teddy bear|🕯️ candle|🛀 bath relax|🧘 yoga meditate|🥱 yawn tired|😌 relieved calm|😪 sleepy|🫠 melt relax|🧖 spa relax|💆 massage head|🪷 lotus calm|🌅 sunrise morning|🌄 sunrise mountain|🌇 sunset|⏰ alarm clock|⏲️ timer|🕰️ clock|🔕 silent mute|🔇 mute|🌡️ temperature`,
  'Body': `🦶 foot|🦵 leg|🦿 leg mechanical|👣 footprints feet|🧠 brain head|👤 head person|🗣️ speaking head|💪 arm strong|🫁 lungs breathe|❤️ heart|🫀 heart anatomical|🦴 bone back|👃 nose snore|👄 mouth|👂 ear|👀 eyes|🙆 ok arms up|🙇 bow|🧍 standing|🧎 kneel|🧑‍🦽 wheelchair|🤸 cartwheel|🙌 raise hands|👍 thumbs up|👎 thumbs down|✋ hand stop|🤚 raised hand|👆 point up|👇 point down|☝️ index up`,
  'Faces': `😀 grin|😃 smile|😄 happy|😁 beam|😆 laugh|😅 sweat|🤣 rofl|😂 joy|🙂 slight smile|😉 wink|😊 blush|😇 angel|🥰 love|😍 heart eyes|😎 cool sunglasses|🤓 nerd|🧐 monocle|😐 neutral|😑 expressionless|😶 no mouth|🙄 eye roll|😏 smirk|😮 surprised|😲 astonished|🥺 pleading|😢 cry|😭 sob|😤 huff|😡 angry|🤯 mind blown|🥳 party|🤠 cowboy|👻 ghost|💀 skull|🤖 robot|👽 alien|🐱 cat|🐶 dog|🐻 bear|🐼 panda|🐨 koala|🦥 sloth slow|🐢 turtle slow|🐇 rabbit fast`,
  'Objects': `📺 tv television|🎮 game controller|🕹️ joystick|📖 book read|📚 books|📱 phone|💻 laptop|🎧 headphones|🎵 music|🔊 speaker loud|💡 light bulb|🔦 flashlight|🛋️ sofa|🚪 door|🪟 window|🧺 basket|🧦 socks|👕 shirt|☕ coffee|🍵 tea|🥛 milk|🍷 wine|🍿 popcorn|🍕 pizza|🍪 cookie|🎁 gift|🎈 balloon|⚙️ gear settings|🔧 wrench|🔩 bolt|🪛 screwdriver|🔋 battery|🔌 plug|🧲 magnet|📡 antenna|🛰️ satellite|⌚ watch|📷 camera|✏️ pencil|📌 pin|🔑 key|🔒 lock|🔓 unlock`,
  'Space & travel': `🚀 rocket launch zero gravity|🛸 ufo|🪐 planet|🌍 earth|🌙 moon|☄️ comet|🌞 sun|🛫 takeoff|🛬 landing|✈️ plane|🚁 helicopter|⛵ sailboat|🚤 speedboat|🚂 train|🚗 car|🏎️ race car fast|🛵 scooter|🚲 bike|🛶 canoe|🎢 roller coaster|🎡 ferris wheel|🏖️ beach|🏝️ island|⛰️ mountain|🏔️ snow mountain|🌋 volcano|🏕️ camping|🌊 wave water|☁️ cloud|🌈 rainbow|❄️ snow cold|🔥 fire hot|⚡ lightning fast|🌪️ tornado|🌬️ wind`,
  'Activities': `⚽ soccer football|🏀 basketball|🏈 american football|⚾ baseball|🎾 tennis|🏐 volleyball|🎳 bowling|⛳ golf|🏓 ping pong|🥊 boxing|🏋️ weights gym|🚴 cycling|🏊 swim|🏄 surf|🧗 climb|🤿 dive|🎯 target|🎲 dice|♟️ chess|🃏 cards|🎰 slots|🧩 puzzle|🎨 paint art|🎬 movie|🎤 microphone|🎸 guitar|🎹 piano|🥁 drum|🎻 violin|🏆 trophy|🥇 gold medal|🎉 party|🎊 confetti`,
  'Symbols': `✅ check yes|❌ cross no|⛔ no entry stop|🛑 stop sign|⚠️ warning|❗ exclamation|❓ question|💯 hundred|🔴 red circle|🟠 orange circle|🟡 yellow circle|🟢 green circle|🔵 blue circle|🟣 purple circle|⚫ black circle|⚪ white circle|🟥 red square|🟧 orange square|🟨 yellow square|🟩 green square|🟦 blue square|🟪 purple square|⬛ black square|⬜ white square|🔶 orange diamond|🔷 blue diamond|♾️ infinity|➕ plus|➖ minus|✖️ multiply|💠 diamond|🔘 radio button|1️⃣ one|2️⃣ two|3️⃣ three|4️⃣ four|🅰️ a|🅱️ b|🆗 ok|🆒 cool|🆕 new|💤 zzz`,
};

export const EMOJI = Object.fromEntries(Object.entries(raw).map(([cat, list]) =>
  [cat, list.split('|').map(e => { const i = e.indexOf(' '); return { e: e.slice(0, i), k: e.slice(i + 1) }; })]));

export function searchEmoji(q) {
  q = q.trim().toLowerCase();
  const seen = new Set(), out = [];
  for (const list of Object.values(EMOJI)) for (const it of list)
    if (!seen.has(it.e) && it.k.includes(q)) { seen.add(it.e); out.push(it); }
  return out;
}
