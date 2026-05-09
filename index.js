const { Client, GatewayIntentBits, Partials, PermissionFlagsBits } = require("discord.js");

const TARGET_USER_ID = "1385294502993858691";
const TIMEOUT_DURATION_MS = 60 * 1000;
const WINDOW_MS = 24 * 60 * 60 * 1000;

function randomThreshold() {
  return Math.floor(Math.random() * 10) + 1;
}

let messageTimes = [];
let currentThreshold = randomThreshold();
let paused = false;
const timeoutHistory = [];

function pruneOldMessages() {
  const cutoff = Date.now() - WINDOW_MS;
  messageTimes = messageTimes.filter((t) => t > cutoff);
}

function resetCounter() {
  messageTimes = [];
  currentThreshold = randomThreshold();
  console.log(`[BOT] Licznik zresetowany — nowy próg: ${currentThreshold}`);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
  ],
  partials: [Partials.Message, Partials.Channel],
});

client.once("clientReady", () => {
  console.log(`[BOT] Gotowy! Zalogowany jako: ${client.user.tag}`);
  console.log(`[BOT] Próg startowy: ${currentThreshold} wiadomości`);
});

client.on("messageCreate", async (message) => {
  if (message.author.bot) return;
  if (!message.guild) return;

  const content = message.content.trim().toLowerCase();

  if (message.author.id !== TARGET_USER_ID) {
    if (content === "!help") {
      await message.reply(
        `📖 **Komendy bota**\n` +
        `\`!help\` — lista komend\n` +
        `\`!status\` — stan bota, próg i licznik\n` +
        `\`!stop\` — wstrzymaj bota\n` +
        `\`!start\` — wznów bota (losuje nowy próg)\n` +
        `\`!reset\` — zeruje licznik, nowy losowy próg\n` +
        `\`!prog <liczba>\` — ustaw własny próg, np. \`!prog 3\`\n` +
        `\`!historia\` — ostatnie 5 timeoutów`
      );
      return;
    }
    if (content === "!stop") {
      paused = true;
      console.log("[BOT] Zatrzymany przez użytkownika");
      await message.reply("🛑 Bot zatrzymany. Użyj `!start` żeby wznowić.");
      return;
    }
    if (content === "!start") {
      paused = false;
      resetCounter();
      console.log("[BOT] Wznowiony przez użytkownika");
      await message.reply(`✅ Bot wznowiony! Nowy próg: **${currentThreshold}** wiadomości.`);
      return;
    }
    if (content.startsWith("!prog ")) {
      const num = parseInt(content.slice(6).trim(), 10);
      if (isNaN(num) || num < 1) {
        await message.reply("❌ Podaj poprawną liczbę, np. `!prog 3`");
        return;
      }
      messageTimes = [];
      currentThreshold = num;
      console.log(`[BOT] Próg ustawiony ręcznie na: ${currentThreshold}`);
      await message.reply(`🎯 Próg ustawiony na **${currentThreshold}** wiadomości. Licznik zresetowany.`);
      return;
    }
    if (content === "!reset") {
      resetCounter();
      await message.reply(`🔄 Licznik zresetowany! Nowy próg: **${currentThreshold}** wiadomości.`);
      return;
    }
    if (content === "!historia") {
      if (timeoutHistory.length === 0) {
        await message.reply("📜 Brak historii — żadnego timeoutu jeszcze nie było.");
        return;
      }
      const lines = timeoutHistory
        .slice(-5)
        .reverse()
        .map((entry, i) => {
          const d = entry.date;
          const date = `${d.toLocaleDateString("pl-PL")} ${d.toLocaleTimeString("pl-PL")}`;
          return `${i + 1}. 🔇 ${date} — po **${entry.messagesNeeded}** wiadomościach`;
        })
        .join("\n");
      await message.reply(`📜 **Ostatnie timeouty:**\n${lines}`);
      return;
    }
    if (content === "!status") {
      pruneOldMessages();
      const remaining = currentThreshold - messageTimes.length;
      const status = paused
        ? "🛑 **Zatrzymany** (`!start` żeby wznowić)"
        : "✅ **Aktywny**";
      await message.reply(
        `📊 **Status bota**\n` +
        `Stan: ${status}\n` +
        `Próg: **${currentThreshold}** wiadomości\n` +
        `Naliczone w ostatnich 24h: **${messageTimes.length}**\n` +
        `Do timeoutu brakuje: **${Math.max(0, remaining)}** wiadomości`
      );
      return;
    }
    return;
  }

  if (paused) return;

  pruneOldMessages();
  messageTimes.push(Date.now());

  console.log(`[BOT] Wiadomość od celu: ${messageTimes.length}/${currentThreshold}`);

  if (messageTimes.length >= currentThreshold) {
    let member = null;
    try {
      member = await message.guild.members.fetch(TARGET_USER_ID);
    } catch {
      console.warn("[BOT] Nie można pobrać członka serwera");
      resetCounter();
      return;
    }

    const botMember = message.guild.members.me;
    if (!botMember?.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      console.warn("[BOT] Brak uprawnień do moderowania");
      resetCounter();
      return;
    }

    if (!member.moderatable) {
      console.warn("[BOT] Nie można nałożyć kary — za wysoka ranga");
      resetCounter();
      return;
    }

    try {
      await member.timeout(TIMEOUT_DURATION_MS, "Spam — za dużo wiadomości w ciągu 24h");
      await message.channel.send(`🔇 <@${TARGET_USER_ID}> dostał/a timeout na 60 sekund!`);
      timeoutHistory.push({ date: new Date(), messagesNeeded: messageTimes.length });
      if (timeoutHistory.length > 5) timeoutHistory.shift();
      console.log(`[BOT] Timeout nałożony po ${messageTimes.length} wiadomościach`);
    } catch (err) {
      console.error("[BOT] Błąd podczas nakładania timeoutu:", err);
    }

    resetCounter();
  }
});

const token = process.env.DISCORD_BOT_TOKEN;
if (!token) {
  console.error("[BOT] Brak DISCORD_BOT_TOKEN! Ustaw zmienną środowiskową.");
  process.exit(1);
}

client.login(token).catch((err) => {
  console.error("[BOT] Błąd logowania:", err);
  process.exit(1);
});
