const {
  Client,
  GatewayIntentBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  UserSelectMenuBuilder,
  ComponentType,
  REST,
  Routes,
  SlashCommandBuilder,
  ChannelType
} = require("discord.js");
const fs = require("fs");
const express = require("express");
const bodyParser = require("body-parser");

/* ================= [ НАСТРОЙКИ СЕМЬИ META ] ================= */
let META_IMAGE = "https://cdn.discordapp.com/attachments/1520394577222172675/1520427420333637862/Gemini_Generated_Image_vx5awhvx5awhvx5a.png?ex=6a4127e1&is=6a3fd661&hm=169a0e6ea041e124d9ba168a5c46e5b40c09e4612d8e61355569bc521eac4cb9&";

let CONFIG = {
  COMMAND_CHANNEL_ID: "1520394576999747677",
  MAIN_LOG_CHANNEL: "1520394577222172679",
  REPORT_LOG_CHANNEL: "1520394577222172679",
  AFK_LOG_CHANNEL: "1520394577222172679",
  AFK_COMMAND_CHANNEL: "1520394577721295020",
  NEWS_CHANNEL_ID: "1520394577549201415",
  WARN_SYSTEM_CHANNEL: "1520394577549201417",
  WARN_WORKOFF_CHANNEL: "1520394577721295019",
  TIER_CHANNEL_ID: "1490912215341989978",
  POINTS_CHANNEL_ID: "1520394577549201414",
  RANKUP_LOG_CHANNEL: "1520394577222172678", 

  ROLE_ACCEPTED_ID: "1520394576458682395", 
  RANK_2_ROLE_ID:   "1520394576458682396", 
  RANK_3_ROLE_ID:   "1520394576458682397", 

  VACATION_ROLE: "1479988454484869271",
  FINE_ROLE_1:   "1479987457591218410",
  FINE_ROLE_2:   "1479987547395325984",

  IMAGE:      META_IMAGE,
  TIER_IMAGE: META_IMAGE,

  INTERVIEW_CHANNELS: [
    "1480227608846143548",
    "1480227634393649324",
    "1499718934977445979",
    "1499718997225111702",
    "1499719070885482648"
  ],

  ADMIN_ROLES: [
    "1520394576467198072",
    "1520394576467198069",
    "1520394576467198073",
    "1520394576467198068",
    "1520394576467198066",
    "1520394576467198065"
  ]
};

/* Список ролей, которым нужно ВИДЕТЬ ВСЕ личные ветки отчётов.
   Им автоматически выдается право на управление ветками в канале, чтобы не спамить инвайтами. */
const THREAD_ACCESS_ROLES = [
  "1520394576467198066",
  "1520394576467198069",
  "1520867445655736370",
  "1520394576467198068",
  "1521215881634643968",
  "1520394576467198072"
];

// Карта для отслеживания активных веток обзвона рекрутов (Ключ: ID Кандидата, Значение: ID Ветки)
const interviewThreads = new Map();

const threadAccessChannelsCache = new Set();
async function ensureThreadAccessPermissions(channel) {
  if (!channel || !channel.permissionOverwrites) return;
  if (threadAccessChannelsCache.has(channel.id)) return;

  let allOk = true;
  for (const roleId of THREAD_ACCESS_ROLES) {
    await channel.permissionOverwrites.edit(roleId, {
      ManageThreads: true,
      ViewChannel: true,
      ReadMessageHistory: true
    }).catch(e => {
      allOk = false;
      console.error(`⚠️ Не удалось выдать доступ к веткам роли ${roleId} на канале ${channel.id}:`, e.message);
    });
  }
  if (allOk) threadAccessChannelsCache.add(channel.id);
}

// Ровно 3 ветки категорий отчетов, как запрашивалось
const REPORT_CATEGORIES = [
  { id: "gg_arena", label: "📸 Откаты/скрины ГГ (арены)", emoji: "📸" },
  { id: "events",   label: "💣 Откаты ВЗМ, МЦЛ, ВЗЗ, Капты", emoji: "💣" },
  { id: "rp_drops", label: "🎭 РП семья, Дропы, Слежка",  emoji: "🎭" }
];

/* Функция для отложенного удаления веток обзвона через 10 минут после вердикта */
async function scheduleThreadDeletion(guild, uid) {
  const threadId = interviewThreads.get(uid);
  if (!threadId) return;
  
  const thread = await guild.channels.fetch(threadId).catch(() => null);
  if (thread) {
    await thread.send("⏳ **Обзвон завершен / Решение по кандидату принято.** Эта ветка автоматически удалится через **10 минут**.").catch(() => {});
    setTimeout(async () => {
      const t = await guild.channels.fetch(threadId).catch(() => null);
      if (t) await t.delete().catch(() => {});
      if (interviewThreads.get(uid) === threadId) interviewThreads.delete(uid);
    }, 10 * 60 * 1000);
  }
}

const MENU_GIFS = {
  tier:    "https://media.tenor.com/2roX3uxSj3AC/loading.gif",
  zayavka: "https://media.tenor.com/2roX3uxSj3AC/loading.gif",
  capt:    "https://media.tenor.com/2roX3uxSj3AC/loading.gif",
  menu:    "https://media.tenor.com/2roX3uxSj3AC/loading.gif",
  povyshenie: "https://media.tenor.com/2roX3uxSj3AC/loading.gif"
};

let CAPT_CONFIG = {
  CHANNEL_ID: "1520394577381687344",
  IMAGE_URL:  META_IMAGE,
  TIERS: {
    "1": "1520394576458682394",
    "2": "1520394576458682393",
    "3": "1520394576458682392"
  },
  OWNER_ID: "530064311310352415"
};

/* ================= [ ЗАГРУЗКА И СОХРАНЕНИЕ НАСТРОЕК С ВЕБ-САЙТА ] ================= */
const SERVER_CONFIG_FILE = "server_settings.json";

if (fs.existsSync(SERVER_CONFIG_FILE)) {
  try {
    const savedSettings = JSON.parse(fs.readFileSync(SERVER_CONFIG_FILE, "utf8"));
    CONFIG = Object.assign(CONFIG, savedSettings.CONFIG);
    CAPT_CONFIG = Object.assign(CAPT_CONFIG, savedSettings.CAPT_CONFIG);
  } catch(e) {
    console.error("Ошибка загрузки настроек веб-сайта:", e);
  }
}

const saveWebConfig = () => {
  try {
    fs.writeFileSync(SERVER_CONFIG_FILE, JSON.stringify({ CONFIG, CAPT_CONFIG }, null, 2), "utf8");
  } catch(e) {
    console.error("Ошибка сохранения настроек:", e);
  }
};

/* ================= [ ИНФОРМАЦИЯ О ТИРАХ ] ================= */
const TIER_INFO = {
  "3": {
    label: "Tier 3 (Слабый)",
    emoji: "🟢",
    color: "#2ecc71",
    requirements: [
      "✅ Откат спешик + сайга",
      "✅ КД минимум 0.9",
      "✅ Miniмум 6 человек на арене",
      "✅ Выйти хотя бы в 0.9 КД"
    ],
    description:
      "**Требования для Tier 3:**\n" +
      "🔹 Откат спешик + сайга (КД минимум **0.9**)\n" +
      "🔹 Арена от **6 человек**\n" +
      "🔹 Выйти хотя бы в **0.9** КД\n\n" +
      "Нажмите **«Подать заявку на Tier 3»** чтобы продолжить."
  },
  "2": {
    label: "Tier 2 (Средний)",
    emoji: "🟡",
    color: "#f1c40f",
    requirements: [
      "✅ 6 откатов арены (от 6 человек каждый)",
      "✅ КД минимум 1.1",
      "✅ Откат спешик + сайга"
    ],
    description:
      "**Требования для Tier 2:**\n" +
      "🔹 **6 откатов** арены (от **6 человек** каждый)\n" +
      "🔹 КД минимум **1.1**\n" +
      "🔹 Откат спешик + сайга\n\n" +
      "Нажмите **«Подать заявку на Tier 2»** чтобы продолжить."
  },
  "1": {
    label: "Tier 1 (Сильный)",
    emoji: "🔴",
    color: "#e74c3c",
    requirements: [
      "✅ 9 откатов арены (от 6 человек каждый)",
      "✅ КД минимум 1.5",
      "✅ 12 скринов с МП семьи"
    ],
    description:
      "**Требования для Tier 1:**\n" +
      "🔹 **9 откатов** арены (от **6 человек** каждый)\n" +
      "🔹 КД минимум **1.5**\n" +
      "🔹 **12 скринов** участия в МП семьи\n\n" +
      "Нажмите **«Подать заявку на Tier 1»** чтобы продолжить."
  }
};

/* ================= [ ТРЕБОВАНИЯ ПОВЫШЕНИЯ РАНГОВ ] ================= */
const RANKUP_INFO = {
  "1_to_2": {
    title: "Повышение 1 → 2 ранг",
    description:
      "**Требования для повышения с 1 на 2 ранг:**\n" +
      "🔹 Сменить фамилию\n" +
      "🔹 **2 скрина** с арены (КД минимум **0.8**, **500 урона**, **5 убитых** игроков)\n" +
      "🔹 **3 скрина** с МП семьи\n\n" +
      "Нажмите **«Подать заявку»** для отправки доказательств.",
    fields: [
      { id: "ru_nick",    label: "Ваш ник + новая фамилия",                style: TextInputStyle.Short },
      { id: "ru_arena",   label: "2 скрина арены (500 ур., 5 кил, КД 0.8+)", style: TextInputStyle.Paragraph },
      { id: "ru_mp",      label: "3 скрина с МП семьи",                    style: TextInputStyle.Paragraph }
    ]
  },
  "2_to_3": {
    title: "Повышение 2 → 3 ранг",
    description:
      "**Требования для повышения со 2 на 3 ранг:**\n" +
      "🔹 **2 отката** спешик + сайга\n" +
      "🔹 **2 отката** по 5 минут от **1000 урона** и **20 убитых** человек\n" +
      "🔹 КД минимум **1.0**\n" +
      "🔹 **4 скрина** с МП семьи\n\n" +
      "Нажмите **«Подать заявку»** для отправки доказательств.",
    fields: [
      { id: "ru_nick",    label: "Ваш ник",                                        style: TextInputStyle.Short },
      { id: "ru_recoil",  label: "2 отката спешик+сайга (ссылки)",                 style: TextInputStyle.Paragraph },
      { id: "ru_5min",    label: "2 отката по 5мин (1000 ур./20 кил) + КД 1.0+",  style: TextInputStyle.Paragraph },
      { id: "ru_mp",      label: "4 скрина с МП семьи",                            style: TextInputStyle.Paragraph }
    ]
  }
};

const activeInterviews = new Map();
let currentCapt = { tier1: [], tier2: [], tier3: [], subs: [] };

const EARN_OPTIONS = [
  { label: 'Капт (5 монет)',           value: 'capt_5' },
  { label: 'Заправка (3 монеты)',       value: 'gas_3' },
  { label: 'Топ 1 на арене (2 монеты)', value: 'arena_2' },
  { label: 'Развозка грина (3 монеты)', value: 'green_3' },
  { label: 'Выезд на трассу (3 монеты)',value: 'highway_3' },
  { label: 'Тайники (2 монеты)',         value: 'stashes_2' },
  { label: 'Мойка машин (3 монеты)',     value: 'carwash_3' },
  { label: 'Загрузка коробок (1 монета)',value: 'boxes_1' },
  { label: 'Другой контракт (1 монета)', value: 'other_1' }
];

/* ================= [ БАЗА ДАННЫХ ] ================= */
let db = { points: {}, accepts: {}, tierCooldowns: {} };
if (fs.existsSync("db.json")) {
  try { db = Object.assign({ points: {}, accepts: {}, tierCooldowns: {} }, JSON.parse(fs.readFileSync("db.json", "utf8"))); }
  catch(e) { console.error("Ошибка чтения db.json:", e); }
}

let afkdb = { roles: {} };
if (fs.existsSync("afkdb.json")) {
  try { afkdb = JSON.parse(fs.readFileSync("afkdb.json", "utf8")); }
  catch(e) { console.error("Ошибка чтения afkdb.json:", e); }
}

const save    = () => { try { fs.writeFileSync("db.json",   JSON.stringify(db,    null, 2)); } catch(e) {} };
const saveAfk = () => { try { fs.writeFileSync("afkdb.json",JSON.stringify(afkdb, null, 2)); } catch(e) {} };
const addPoints = (id, amt) => { db.points[id] = (db.points[id] || 0) + amt; save(); };
const getPoints = (id) => db.points[id] || 0;

setInterval(() => { save(); saveAfk(); }, 5 * 60 * 1000);

/* ================= [ АНИМАЦИЯ ЗАГРУЗКИ ДЛЯ МЕНЮ ] ================= */
function buildProgressBar(percent) {
  const filled = Math.round(percent / 10);
  return "🟦".repeat(filled) + "⬜".repeat(10 - filled);
}

async function playLoadingAnimation(channel, label) {
  const frames = [
    { p: 20,  spin: "◐" },
    { p: 45,  spin: "◓" },
    { p: 70,  spin: "◑" },
    { p: 100, spin: "◒" }
  ];
  const msg = await channel.send({
    content: `${frames[0].spin} **${label}**\n${buildProgressBar(frames[0].p)}  ${frames[0].p}%`
  });
  for (let i = 1; i < frames.length; i++) {
    await new Promise(r => setTimeout(r, 350));
    await msg.edit({
      content: `${frames[i].spin} **${label}**\n${buildProgressBar(frames[i].p)}  ${frames[i].p}%`
    }).catch(() => {});
  }
  await new Promise(r => setTimeout(r, 250));
  return msg;
}

async function sendAnimatedMenu(channel, label, gifUrl, { embeds, components }) {
  const loadingMsg = await playLoadingAnimation(channel, label);
  const finalEmbeds = embeds.map(e => (gifUrl ? EmbedBuilder.from(e).setImage(gifUrl) : e));
  await loadingMsg.edit({ content: "", embeds: finalEmbeds, components: components || [] }).catch(async () => {
    await loadingMsg.delete().catch(() => {});
    await channel.send({ embeds: finalEmbeds, components: components || [] });
  });
  return loadingMsg;
}

async function cleanupThreadSystemMessages(thread) {
  try {
    const recent = await thread.messages.fetch({ limit: 50 }).catch(() => null);
    if (!recent) return;
    const systemMsgs = recent.filter(m => m.system);
    if (systemMsgs.size === 0) return;
    if (systemMsgs.size === 1) {
      await systemMsgs.first().delete().catch(() => {});
    } else {
      await thread.bulkDelete(systemMsgs, true).catch(async () => {
        for (const [, m] of systemMsgs) await m.delete().catch(() => {});
      });
    }
  } catch (e) {
    console.error("⚠️ Не удалось подчистить служебные сообщения ветки:", e.message);
  }
}

let membersCacheTime = 0;
const MEMBERS_CACHE_TTL = 5 * 60 * 1000;
async function fetchMembersCached(guild) {
  const now = Date.now();
  if (now - membersCacheTime > MEMBERS_CACHE_TTL || guild.members.cache.size < 2) {
    await guild.members.fetch().catch(() => {});
    membersCacheTime = now;
  }
  return guild.members.cache;
}

/* ================= [ ИНИЦИАЛИЗАЦИЯ БОТА ] ================= */
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers
  ],
});

const notifyBlocked = async (guild, member) => {
  try {
    const ch = await guild.channels.fetch(CONFIG.AFK_LOG_CHANNEL).catch(() => null);
    if (ch) ch.send(`⚠️ **ВНИМАНИЕ!** <@${member.id}> закрыл ЛС или заблокировал бота.`);
  } catch(e) {}
};

const openInterviewChannels = async (guild, userId) => {
  for (const chId of CONFIG.INTERVIEW_CHANNELS) {
    try {
      const ch = await guild.channels.fetch(chId).catch(() => null);
      if (ch) await ch.permissionOverwrites.create(userId, { ViewChannel: true, Connect: true }).catch(() => {});
    } catch(e) {}
  }
};

const closeInterviewChannels = async (guild, userId) => {
  for (const chId of CONFIG.INTERVIEW_CHANNELS) {
    try {
      const ch = await guild.channels.fetch(chId).catch(() => null);
      if (ch) await ch.permissionOverwrites.delete(userId).catch(() => {});
    } catch(e) {}
  }
};

async function createSingleThread(parentChannel, name, reason) {
  let thread = null;
  let isPrivate = true;
  try {
    thread = await parentChannel.threads.create({
      name, type: ChannelType.GuildPrivateThread, autoArchiveDuration: 10080, reason
    });
  } catch (e) {
    isPrivate = false;
    try {
      thread = await parentChannel.threads.create({
        name, type: ChannelType.PublicThread, autoArchiveDuration: 10080, reason: `${reason} (fallback)`
      });
    } catch (e2) {
      return { thread: null, isPrivate: false, error: e2.message };
    }
  }
  return { thread, isPrivate, error: null };
}

async function addStandardMembers(thread, guild, targetMember, invokerUser) {
  // Добавляем самого кандидата/владельца отчета
  await thread.members.add(targetMember.id).catch(() => {});
  
  // Добавляем администратора, который вызвал команду (если это не сам кандидат)
  if (targetMember.id !== invokerUser.id) {
    await thread.members.add(invokerUser.id).catch(() => {});
  }

  // ================= [ АВТОДОБАВЛЕНИЕ УЧАСТНИКОВ С РОЛЬЮ ] =================
  try {
    // Используем функцию получения участников с кэшем, чтобы не нагружать Discord API
    const cachedMembers = await fetchMembersCached(guild);
    
    // Фильтруем людей: наличие нужной роли и чтобы это не был бот
    const roleMembers = cachedMembers.filter(m => m.roles.cache.has("1520394576467198066") && !m.user.bot);
    
    // Добавляем каждого человека с этой ролью в ветку
    for (const [memberId] of roleMembers) {
      await thread.members.add(memberId).catch(() => {});
    }
  } catch (err) {
    console.error("⚠️ Не удалось добавить участников с ролью 1520394576467198066 в ветку:", err.message);
  }
  // =========================================================================

  await cleanupThreadSystemMessages(thread);
  return 0;
}

/* СОЗДАНИЕ ГРУППЫ ИЗ 3 ВЕТОК ОТЧЕТОВ С КРАСИВЫМ ИНТЕРФЕЙСОМ КНОПОК */
async function createReportThread(guild, parentChannel, targetMember, invokerUser) {
  await ensureThreadAccessPermissions(parentChannel);

  const mainRes = await createSingleThread(
    parentChannel,
    `Личная ветка - ${targetMember.user.username}`,
    'Личная ветка для отчетов'
  );
  if (!mainRes.thread) return { thread: null, error: mainRes.error };

  const mainThread = mainRes.thread;
  const isPrivate = mainRes.isPrivate;
  await addStandardMembers(mainThread, guild, targetMember, invokerUser);

  const categoryThreads = [];
  for (const cat of REPORT_CATEGORIES) {
    const res = await createSingleThread(
      parentChannel,
      `${targetMember.user.username} — ${cat.label.replace(/^\p{Emoji}\s*/u, '')}`,
      `Ветка категории "${cat.label}"`
    );
    if (res.thread) {
      await addStandardMembers(res.thread, guild, targetMember, invokerUser);
      await res.thread.send({
        content: `${cat.emoji} Ветка категории **${cat.label}** для ${targetMember}.\n` +
                 `Сюда необходимо прикреплять материалы строго по данной категории.`
      }).catch(() => {});
      categoryThreads.push({ ...cat, thread: res.thread });
    }
  }

  const navRows = [];
  for (let i = 0; i < categoryThreads.length; i += 5) {
    const slice = categoryThreads.slice(i, i + 5);
    navRows.push(new ActionRowBuilder().addComponents(
      slice.map(c => new ButtonBuilder()
        .setLabel(c.label.replace(/^\p{Emoji}\s*/u, ''))
        .setEmoji(c.emoji)
        .setStyle(ButtonStyle.Link)
        .setURL(`https://discord.com/channels/${guild.id}/${c.thread.id}`)
      )
    ));
  }

  await mainThread.send({
    content: `👋 Привет, ${targetMember}! Это твоя личная папка веток для предоставления отчетов.\n\n` +
             `**Все материалы разделены ровно на 3 ветки — жми на нужную кнопку ниже и загружай фиксации:**\n` +
             categoryThreads.map(c => `${c.emoji} **${c.label}** — <#${c.thread.id}>`).join('\n') + '\n\n' +
             (isPrivate
               ? `🔒 *Ветки полностью приватны — их видишь только ты и руководство.*`
               : `ℹ️ *Ветки созданы публичными из-за настроек сообщества сервера.*`),
    components: navRows
  });

  return { thread: mainThread, isPrivate, categoryThreads, error: null };
}

/* ================= [ СЛЭШ-КОМАНДЫ ] ================= */
const commands = [
  new SlashCommandBuilder().setName('новости').setDescription('Разослать новость семье Meta').addStringOption(opt => opt.setName('текст').setDescription('Текст новости').setRequired(true)),
  new SlashCommandBuilder().setName('спам').setDescription('Разослать спам в ЛС всем участникам Meta о капте').addStringOption(opt => opt.setName('текст').setDescription('Текст сообщения').setRequired(false)),
  new SlashCommandBuilder().setName('тир').setDescription('Панель получения тира'),
  new SlashCommandBuilder().setName('give').setDescription('Выдать Мета Коины игроку').addUserOption(opt => opt.setName('user').setDescription('Кому').setRequired(true)).addIntegerOption(opt => opt.setName('amount').setDescription('Количество').setRequired(true)),
  new SlashCommandBuilder().setName('menu').setDescription('Открыть систему баллов Meta'),
  new SlashCommandBuilder().setName('заявка').setDescription('Открыть панель заявки в Meta'),
  new SlashCommandBuilder().setName('afk').setDescription('Управление статусом AFK / Отпуск'),
  new SlashCommandBuilder().setName('startcapt').setDescription('Начать сбор на капт Meta'),
  new SlashCommandBuilder().setName('капт').setDescription('Оповещение о капте Meta').addStringOption(opt => opt.setName('time').setDescription('Время').setRequired(false)),
  new SlashCommandBuilder().setName('clear').setDescription('Очистить сообщения в чате').addIntegerOption(opt => opt.setName('amount').setDescription('От 1 до 100').setRequired(true)),
  new SlashCommandBuilder().setName('отчеты').setDescription('Панель еженедельного отчёта'),
  new SlashCommandBuilder().setName('повышение').setDescription('Панель повышения ранга'),
  new SlashCommandBuilder().setName('оповещение').setDescription('Отправить важное сообщение с галочкой о прочтении').addStringOption(opt => opt.setName('текст').setDescription('Текст').setRequired(true)),
  new SlashCommandBuilder().setName('прочитал').setDescription('Отправить оповещение с кнопкой "Я прочитал"').addStringOption(opt => opt.setName('текст').setDescription('Текст оповещения').setRequired(true)),
  new SlashCommandBuilder().setName('ветка').setDescription('Панель интерактивного создания личных веток отчётов (Выбор из меню)'),
];

/* ================= [ ЗАПУСК БОТА ] ================= */
client.once("ready", async () => {
  console.log(`🤖 Бот ${client.user.tag} запущен и готов к работе!`);
  const rest = new REST({ version: '10' }).setToken(process.env.TOKEN);
  try {
    const guild = client.guilds.cache.first();
    if (guild) {
      await rest.put(Routes.applicationGuildCommands(client.user.id, guild.id), { body: commands.map(cmd => cmd.toJSON()) });
      console.log(`✅ Команды зарегистрированы для сервера ${guild.name}`);
    } else {
      await rest.put(Routes.applicationCommands(client.user.id), { body: commands.map(cmd => cmd.toJSON()) });
    }
  } catch (error) {
    console.error('Ошибка регистрации команд:', error);
  }
  await checkConfig();
});

async function checkConfig() {
  const guild = client.guilds.cache.first();
  if (!guild) return;
  console.log(`\n🔍 Проверка конфигурации: ${guild.name} (${guild.id})\n`);
  const channelFields = ["COMMAND_CHANNEL_ID","MAIN_LOG_CHANNEL","REPORT_LOG_CHANNEL","AFK_LOG_CHANNEL","AFK_COMMAND_CHANNEL","NEWS_CHANNEL_ID","WARN_SYSTEM_CHANNEL","WARN_WORKOFF_CHANNEL","TIER_CHANNEL_ID","POINTS_CHANNEL_ID","RANKUP_LOG_CHANNEL"];
  const roleFields    = ["ROLE_ACCEPTED_ID","RANK_2_ROLE_ID","RANK_3_ROLE_ID","VACATION_ROLE","FINE_ROLE_1","FINE_ROLE_2"];
  let problems = 0;
  for (const f of channelFields) {
    const ch = await guild.channels.fetch(CONFIG[f]).catch(() => null);
    if (!ch) problems++;
  }
  for (const f of roleFields) {
    const r = await guild.roles.fetch(CONFIG[f]).catch(() => null);
    if (!r) problems++;
  }
  if (problems === 0) console.log(`🎉 Все ID валидны!\n`);
}

function buildCaptEmbed() {
  const fmt = (arr) => arr.length > 0 ? arr.map(id => `<@${id}>`).join('\n') : "Пусто";
  return new EmbedBuilder()
    .setTitle("⚔️ Война Семей Meta (Капт)")
    .setDescription("Нажмите кнопку ниже, чтобы записаться на капт.")
    .setColor("#2b2d31")
    .setImage(CAPT_CONFIG.IMAGE_URL)
    .addFields(
      { name: `Tier 1: (${currentCapt.tier1.length})`, value: fmt(currentCapt.tier1), inline: true },
      { name: `Tier 2: (${currentCapt.tier2.length})`, value: fmt(currentCapt.tier2), inline: true },
      { name: `Tier 3: (${currentCapt.tier3.length})`, value: fmt(currentCapt.tier3), inline: true },
      { name: `Замены: (${currentCapt.subs.length})`,  value: fmt(currentCapt.subs),  inline: false }
    );
}

/* ================= [ ТЕКСТОВЫЕ КОМАНДЫ (MESSAGE CREATE) ] ================= */
client.on("messageCreate", async message => {
  if (message.author.bot || !message.guild) return;

  if (message.content.startsWith("\\прочитал ")) {
    if (!message.member || !CONFIG.ADMIN_ROLES.some(r => message.member.roles.cache.has(r))) return;
    const text = message.content.slice(10).trim();
    if (!text) return;
    await message.delete().catch(() => {});
    const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("READ_BTN").setLabel("✅ Я прочитал").setStyle(ButtonStyle.Success));
    await message.channel.send({ content: `📢 **ВНИМАНИЕ!**\n\n${text}\n\n*Ребята, кто прочитал — ставьте галку ниже!*`, components: [row] });
    return;
  }

  // Обновленная текстовая команда \ветка теперь тоже вызывает красивое интерактивное меню
  if (message.content.startsWith("\\ветка")) {
    if (!message.member || !CONFIG.ADMIN_ROLES.some(r => message.member.roles.cache.has(r))) return;
    await message.delete().catch(() => {});

    const userSelect = new UserSelectMenuBuilder()
      .setCustomId('thread_user_select')
      .setPlaceholder('Выберите пользователя для создания веток')
      .setMaxValues(1);

    const row = new ActionRowBuilder().addComponents(userSelect);
    await message.channel.send({
      content: '👥 **Панель управления доступом к веткам:**\nВыберите нужного человека в меню ниже:',
      components: [row]
    });
    return;
  }
});

/* ================= [ ОБРАБОТКА ВЗАИМОДЕЙСТВИЙ ] ================= */
client.on("interactionCreate", async i => {
  try {

    /* ===== СЛЭШ КОМАНДЫ ===== */
    if (i.isChatInputCommand()) {
      const cmd = i.commandName;

      if (cmd === 'clear') {
        if (!CONFIG.ADMIN_ROLES.some(r => i.member.roles.cache.has(r))) return i.reply({ content: "❌ У вас нет прав.", ephemeral: true });
        const n = i.options.getInteger('amount');
        if (n < 1 || n > 100) return i.reply({ content: "❌ Укажите число от 1 до 100.", ephemeral: true });
        await i.channel.bulkDelete(n, true).catch(() => {});
        return i.reply({ content: `✅ Удалено сообщений: ${n}.`, ephemeral: true });
      }

      if (cmd === 'новости') {
        if (!CONFIG.ADMIN_ROLES.some(r => i.member.roles.cache.has(r))) return i.reply({ content: "❌ Нет прав.", ephemeral: true });
        await i.deferReply({ ephemeral: true });
        const text = i.options.getString('текст');
        const embed = new EmbedBuilder().setTitle("📢 ВАЖНАЯ НОВОСТЬ META").setDescription(text).setColor("Red").setTimestamp();
        const newsCh = await i.guild.channels.fetch(CONFIG.NEWS_CHANNEL_ID).catch(() => null);
        if (newsCh) await newsCh.send({ embeds: [embed] }).catch(() => {});
        const members = await fetchMembersCached(i.guild);
        const targets = members.filter(m => !m.user.bot);
        let sent = 0;
        for (const [, m] of targets) {
          try { await m.send({ embeds: [embed] }); sent++; } catch { notifyBlocked(i.guild, m); }
        }
        return i.editReply(`✅ Новость опубликована. Доставлено: **${sent}** участников.`);
      }

      if (cmd === 'оповещение' || cmd === 'прочитал') {
        if (!CONFIG.ADMIN_ROLES.some(r => i.member.roles.cache.has(r))) return i.reply({ content: "❌ Нет прав.", ephemeral: true });
        const text = i.options.getString('текст');
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("READ_BTN").setLabel("✅ Я прочитал").setStyle(ButtonStyle.Success));
        await i.channel.send({ content: `📢 **ВНИМАНИЕ!**\n\n${text}\n\n*Ребята, кто прочитал — ставьте галку ниже!*`, components: [row] });
        return i.reply({ content: "✅ Оповещение отправлено.", ephemeral: true });
      }

      // Обновленная слэш команда /ветка выдает меню выбора пользователя
      if (cmd === 'ветка') {
        if (!CONFIG.ADMIN_ROLES.some(r => i.member.roles.cache.has(r))) return i.reply({ content: "❌ Нет прав.", ephemeral: true });
        const userSelect = new UserSelectMenuBuilder()
          .setCustomId('thread_user_select')
          .setPlaceholder('Выбери пользователя для создания веток отчетов')
          .setMaxValues(1);
        const row = new ActionRowBuilder().addComponents(userSelect);
        return i.reply({
          content: '👥 **Панель управления доступом к веткам:**\nВыберите нужного человека в меню ниже:',
          components: [row],
          ephemeral: true
        });
      }

      if (cmd === 'тир') {
        const embed = new EmbedBuilder()
          .setTitle("🎯 СИСТЕМА ТИРОВ META")
          .setDescription("Выберите тир для ознакомления с требованиями.\n\n🔴 **Tier 1** — Сильный\n🟡 **Tier 2** — Средний\n🟢 **Tier 3** — Слабый (для начинающих)")
          .setImage(CONFIG.TIER_IMAGE).setColor("#8A2BE2");
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("TIER_INFO.1").setLabel("🔴 Tier 1").setStyle(ButtonStyle.Danger),
          new ButtonBuilder().setCustomId("TIER_INFO.2").setLabel("🟡 Tier 2").setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId("TIER_INFO.3").setLabel("🟢 Tier 3").setStyle(ButtonStyle.Success)
        );
        await i.channel.send({ embeds: [embed], components: [row] });
        return i.reply({ content: "✅ Панель тиров отправлена.", ephemeral: true });
      }

      if (cmd === 'give') {
        if (!CONFIG.ADMIN_ROLES.some(r => i.member.roles.cache.has(r))) return i.reply({ content: "❌ Нет прав.", ephemeral: true });
        const user = i.options.getUser('user');
        const amt  = i.options.getInteger('amount');
        addPoints(user.id, amt);
        return i.reply({ content: `✅ Выдано ${amt} 🪙 Мета Коинов игроку ${user}`, ephemeral: true });
      }

      if (cmd === 'menu') {
        const embed = new EmbedBuilder()
          .setTitle("🪙 СИСТЕМА МЕТА КОИНОВ")
          .setDescription("**Мета Коины** — валюта семьи META.\n\n🟢 **Заработать** — отправьте отчет\n💎 **Баланс** — проверьте баланс\n⬆️ **Повышение** — подать заявку")
          .setImage(CONFIG.IMAGE).setColor("#00d4ff");
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("earn_btn").setLabel("🟢 Заработать").setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId("balance_btn").setLabel("💎 Баланс").setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId("rankup_menu_btn").setLabel("⬆️ Повышение").setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId("shop_btn").setLabel("🛒 Магазин").setStyle(ButtonStyle.Secondary)
        );
        await i.channel.send({ embeds: [embed], components: [row] });
        return i.reply({ content: "✅ Главное меню отправлено.", ephemeral: true });
      }

      if (cmd === 'заявка') {
        const embed = new EmbedBuilder()
          .setTitle("📝 ЗАЯВКА В СЕМЬЮ META")
          .setDescription("Хочешь попасть в нашу семью? Ознакомься с условиями ниже и нажми кнопку **«Подать заявку»**.")
          .setImage(CONFIG.IMAGE).setColor("#ff0000");
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("apply_start").setLabel("Подать заявку").setStyle(ButtonStyle.Danger));
        await i.channel.send({ embeds: [embed], components: [row] });
        return i.reply({ content: "✅ Панель заявок создана.", ephemeral: true });
      }

      if (cmd === 'afk') {
        const embed = new EmbedBuilder()
          .setTitle("💤 УПРАВЛЕНИЕ AFK / ОТПУСКАМИ")
          .setDescription("🏖 **Отпуск** — Подать заявку на отпуск.\n🌙 **Уйти в AFK** — Снять роли.\n✅ **Выйти из AFK** — Вернуть роли.")
          .setImage(CONFIG.IMAGE).setColor("#2f3136");
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("afk_vacation").setLabel("🏖 В отпуск").setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId("afk_on").setLabel("🌙 Включить AFK").setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId("afk_off").setLabel("✅ Я вернулся").setStyle(ButtonStyle.Success)
        );
        await i.channel.send({ embeds: [embed], components: [row] });
        return i.reply({ content: "✅ AFK-панель выведена.", ephemeral: true });
      }

      if (cmd === 'startcapt') {
        if (!CONFIG.ADMIN_ROLES.some(r => i.member.roles.cache.has(r))) return i.reply({ content: "❌ Нет прав.", ephemeral: true });
        currentCapt = { tier1: [], tier2: [], tier3: [], subs: [] };
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("capt_plus").setLabel("➕ На Капт").setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId("capt_sub").setLabel("🔄 В Замену").setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId("capt_minus").setLabel("❌ Выйти").setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId("capt_force").setLabel("✏️ Вписать").setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId("capt_remove").setLabel("🧹 Кикнуть").setStyle(ButtonStyle.Danger)
        );
        await i.channel.send({ embeds: [buildCaptEmbed()], components: [row] });
        return i.reply({ content: "✅ Регистрация на капт запущена.", ephemeral: true });
      }

      if (cmd === 'капт') {
        if (!CONFIG.ADMIN_ROLES.some(r => i.member.roles.cache.has(r))) return i.reply({ content: "❌ Нет прав.", ephemeral: true });
        await i.deferReply({ ephemeral: true });
        const time = i.options.getString('time') || "ближайшее время";
        const cachedMembers = await fetchMembersCached(i.guild);
        const members = cachedMembers.filter(m => !m.user.bot);
        const embed = new EmbedBuilder().setTitle("⚔️ СБОР НА КАПТ META!").setDescription(`Сбор объявлен! Будьте в игре через: **${time}**!`).setImage(CAPT_CONFIG.IMAGE_URL).setColor("Red");
        members.forEach(async m => { try { await m.send({ embeds: [embed] }); } catch {} });
        return i.editReply(`✅ Рассылка запущена для ${members.size} участников.`);
      }

      if (cmd === 'отчеты') {
        const embed = new EmbedBuilder().setTitle("📋 ЕЖЕНЕДЕЛЬНЫЙ ОТЧЁТ СЕМЬИ META").setDescription("Нажмите кнопку ниже для отправки вашего отчета.").setImage(CONFIG.IMAGE).setColor("#5865F2");
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("WREPORTBTN").setLabel("📋 Отправить отчёт").setStyle(ButtonStyle.Primary));
        await i.channel.send({ embeds: [embed], components: [row] });
        return i.reply({ content: "✅ Панель отчётов готова.", ephemeral: true });
      }

      if (cmd === 'повышение') {
        const embed = new EmbedBuilder()
          .setTitle("⬆️ ПОВЫШЕНИЕ РАНГА META")
          .setDescription("Здесь вы можете подать заявку на повышение ранга согласно актуальной системе.")
          .setImage(CONFIG.IMAGE).setColor("#00d4ff");
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId("RANKUP_INFO.1_to_2").setLabel("⬆️ 1 → 2 ранг").setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId("RANKUP_INFO.2_to_3").setLabel("⬆️ 2 → 3 ранг").setStyle(ButtonStyle.Success)
        );
        await i.channel.send({ embeds: [embed], components: [row] });
        return i.reply({ content: "✅ Панель повышения создана.", ephemeral: true });
      }
    }

    /* ===== ИНТЕРАКТИВНЫЙ ВЫБОР И КНОПКА ДОСТУПА ВЕТОК ===== */
    if (i.isUserSelectMenu() && i.customId === 'thread_user_select') {
      const targetUserId = i.values[0];
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`setup_thread_btn.${targetUserId}`)
          .setLabel('Добавить доступ к веткам')
          .setStyle(ButtonStyle.Success)
      );
      return i.update({
        content: `👤 Выбран пользователь: <@${targetUserId}>.\nНажмите зеленую кнопку ниже, чтобы сгенерировать 3 личные ветки отчетов и предоставить доступ:`,
        components: [row]
      });
    }

    if (i.isButton() && i.customId.startsWith('setup_thread_btn.')) {
      const targetUserId = i.customId.split('.')[1];
      await i.deferUpdate();
      
      const targetMember = await i.guild.members.fetch(targetUserId).catch(() => null);
      if (!targetMember) return i.followUp({ content: "❌ Этот участник не найден на сервере.", ephemeral: true });

      const { thread, error } = await createReportThread(i.guild, i.channel, targetMember, i.user);
      if (!thread) return i.followUp({ content: `❌ Не удалось создать структуру веток: \`${error || 'ошибка'}\``, ephemeral: true });

      return i.followUp({ content: `✅ Успешно создана группа веток для ${targetMember}! Главный узел: <#${thread.id}>`, ephemeral: true });
    }

    /* ===== ФИЛЬТР АДМИН-КНОПОК ===== */
    if (i.isButton()) {
      const isAdminBtn =
        i.customId.startsWith("ADMWATCH.") || i.customId.startsWith("ADMFAM.") ||
        i.customId.startsWith("ADMCALL.")  || i.customId.startsWith("ADMNO.")  ||
        i.customId.startsWith("ADMCALLOFF.") || i.customId.startsWith("ADMTIER.") ||
        i.customId.startsWith("WRWATCH.") || i.customId.startsWith("WROK.")    ||
        i.customId.startsWith("WRFINE1.") || i.customId.startsWith("ADMPTS.")  ||
        i.customId.startsWith("RU_ACCEPT.") || i.customId.startsWith("RU_REJECT.") ||
        i.customId.startsWith("RU_WATCH.");
      if (isAdminBtn && !CONFIG.ADMIN_ROLES.some(r => i.member.roles.cache.has(r))) {
        return i.reply({ content: "❌ Ты не можешь сделать это действие.", ephemeral: true });
      }
    }

    /* ===== ГАЛОЧКА О ПРОЧТЕНИИ ===== */
    if (i.isButton() && i.customId === "READ_BTN") {
      const msg = i.message;
      let content = msg.content;
      const readMarker = "\n\n**Прочитали:**";
      if (!content.includes(readMarker)) content += readMarker;

      if (!content.includes(`<@${i.user.id}>`)) {
         content += `\n- <@${i.user.id}>`;
         await msg.edit({ content });
         return i.reply({ content: "✅ Отмечено как прочитанное!", ephemeral: true });
      } else {
         return i.reply({ content: "❌ Ты уже поставил галочку!", ephemeral: true });
      }
    }

    /* ===== СИСТЕМА ТИРОВ ===== */
    if (i.isButton() && i.customId.startsWith("TIER_INFO.")) {
      const n = i.customId.split(".")[1];
      const info = TIER_INFO[n];
      if (!info) return i.reply({ content: "❌ Тир не найден.", ephemeral: true });

      const embed = new EmbedBuilder()
        .setTitle(`${info.emoji} ОЗНАКОМЛЕНИЕ — ${info.label}`).setDescription(info.description).setColor(info.color)
        .addFields({ name: "📋 Требования", value: info.requirements.join("\n") }).setTimestamp();

      const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`TIER_APPLY.${n}`).setLabel(`✅ Подать заявку на Tier ${n}`).setStyle(ButtonStyle.Primary));
      return i.reply({ embeds: [embed], components: [row], ephemeral: true });
    }

    if (i.isButton() && i.customId.startsWith("TIER_APPLY.")) {
      const n = i.customId.split(".")[1];
      const hasTier3 = i.member.roles.cache.has(CAPT_CONFIG.TIERS["3"]);
      const hasTier2 = i.member.roles.cache.has(CAPT_CONFIG.TIERS["2"]);
      const hasTier1 = i.member.roles.cache.has(CAPT_CONFIG.TIERS["1"]);

      if (n === "2" && !hasTier3) return i.reply({ content: "❌ Вы не можете повыситься на Tier 2, не имея Tier 3!", ephemeral: true });
      if (n === "1" && !hasTier2) return i.reply({ content: "❌ Вы не можете повыситься на Tier 1, не имея Tier 2!", ephemeral: true });
      if (n === "3" && (hasTier3 || hasTier2 || hasTier1)) return i.reply({ content: "❌ У вас уже есть Tier 3 или выше!", ephemeral: true });
      if (n === "2" && (hasTier2 || hasTier1)) return i.reply({ content: "❌ У вас уже есть Tier 2 или выше!", ephemeral: true });

      if (!db.tierCooldowns) db.tierCooldowns = {};
      const lastUpgrade = db.tierCooldowns[i.user.id];
      if (lastUpgrade && (Date.now() - lastUpgrade < 11 * 60 * 60 * 1000)) {
        const remaining = (11 * 60 * 60 * 1000) - (Date.now() - lastUpgrade);
        return i.reply({ content: `❌ Изменять тир можно раз в 11 часов! Осталось: **${Math.floor(remaining / 3600000)}ч. ${Math.floor((remaining % 3600000) / 60000)}мин.**`, ephemeral: true });
      }

      const modal = new ModalBuilder().setCustomId(`TIERM${n}`).setTitle(`Заявка на Tier ${n} — META`);
      modal.addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("tnick").setLabel("Ваш ник и статик").setStyle(TextInputStyle.Short)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("tkd").setLabel("Ваш КД").setStyle(TextInputStyle.Short)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("tskills").setLabel("Откаты спешик+сайга (ссылки)").setStyle(TextInputStyle.Paragraph)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("tarena").setLabel("Доп. фиксации/МП/Арена (ссылки)").setStyle(TextInputStyle.Paragraph))
      );
      return i.showModal(modal);
    }

    if (i.isModalSubmit() && /^TIERM[123]$/.test(i.customId)) {
      const n = i.customId.replace("TIERM", "");
      const logCh = await i.guild.channels.fetch(CONFIG.MAIN_LOG_CHANNEL).catch(() => null);
      if (!logCh) return i.reply({ content: "❌ Канал логов не настроен.", ephemeral: true });
      const info = TIER_INFO[n];
      const emb = new EmbedBuilder()
        .setTitle(`🎯 ЗАЯВКА НА TIER ${n} [META]`).setColor(info.color)
        .addFields(
          { name: "👤 Отправитель", value: `${i.user}` },
          { name: "📝 Ник/Статик",   value: i.fields.getTextInputValue("tnick") },
          { name: "📊 КД",           value: i.fields.getTextInputValue("tkd") },
          { name: "🎬 Откаты",       value: i.fields.getTextInputValue("tskills") },
          { name: "🏟 Доп. фикса",   value: i.fields.getTextInputValue("tarena") },
          { name: "📊 Статус",       value: "⏳ На рассмотрении" }
        ).setTimestamp();
      const uid = i.user.id;
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`ADMWATCH.${uid}`).setLabel("👀 Взял на проверку").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`ADMTIER.${uid}.${n}`).setLabel(`✅ Одобрить Tier ${n}`).setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId("ADMNO." + uid).setLabel("❌ Отказать").setStyle(ButtonStyle.Danger)
      );
      await logCh.send({ embeds: [emb], components: [row] });
      return i.reply({ content: "✅ Заявка на тир отправлена руководству!", ephemeral: true });
    }

    /* ===== СИСТЕМА ПОВЫШЕНИЯ РАНГА ===== */
    if (i.isButton() && i.customId === "rankup_menu_btn") {
      let currentRank = 0;
      if (i.member.roles.cache.has(CONFIG.RANK_2_ROLE_ID)) currentRank = 2;
      else if (i.member.roles.cache.has(CONFIG.ROLE_ACCEPTED_ID)) currentRank = 1;
      if (currentRank === 0) return i.reply({ content: "❌ Вы не состоите в семье.", ephemeral: true });
      if (currentRank >= 3) return i.reply({ content: "✅ У вас уже максимальный ранг!", ephemeral: true });

      const nextKey = `${currentRank}_to_${currentRank + 1}`;
      const info = RANKUP_INFO[nextKey];
      const embed = new EmbedBuilder().setTitle(`⬆️ ${info.title}`).setDescription(info.description).setColor("#00d4ff").setTimestamp();
      const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`RANKUP_APPLY.${nextKey}`).setLabel("📋 Подать заявку").setStyle(ButtonStyle.Primary));
      return i.reply({ embeds: [embed], components: [row], ephemeral: true });
    }

    if (i.isButton() && i.customId.startsWith("RANKUP_INFO.")) {
      const key = i.customId.split(".")[1];
      const info = RANKUP_INFO[key];
      const embed = new EmbedBuilder().setTitle(`⬆️ Ознакомление: ${info.title}`).setDescription(info.description).setColor("#00d4ff").setTimestamp();
      const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`RANKUP_APPLY.${key}`).setLabel("📋 Подать заявку").setStyle(ButtonStyle.Primary));
      return i.reply({ embeds: [embed], components: [row], ephemeral: true });
    }

    if (i.isButton() && i.customId.startsWith("RANKUP_APPLY.")) {
      const key = i.customId.split(".")[1];
      const info = RANKUP_INFO[key];
      const modal = new ModalBuilder().setCustomId(`RANKUPM.${key}`).setTitle(info.title);
      for (const field of info.fields) {
        modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(field.id).setLabel(field.label).setStyle(field.style)));
      }
      return i.showModal(modal);
    }

    if (i.isModalSubmit() && i.customId.startsWith("RANKUPM.")) {
      const key = i.customId.replace("RANKUPM.", "");
      const info = RANKUP_INFO[key];
      const logCh = await i.guild.channels.fetch(CONFIG.RANKUP_LOG_CHANNEL).catch(() => null);
      if (!logCh) return i.reply({ content: "❌ Канал логов не найден.", ephemeral: true });
      const [fromRank, , toRank] = key.split("_");
      const emb = new EmbedBuilder().setTitle(`⬆️ ЗАЯВКА НА ПОВЫШЕНИЕ ${fromRank} → ${toRank} РАНГ`).setColor("#00d4ff").addFields({ name: "👤 Игрок", value: `${i.user}` }).setTimestamp();
      for (const f of info.fields) { try { emb.addFields({ name: f.label, value: i.fields.getTextInputValue(f.id) || "—" }); } catch {} }
      emb.addFields({ name: "📊 Статус", value: "⏳ На рассмотрении" });
      const uid = i.user.id;
      const targetRoleId = toRank === "2" ? CONFIG.RANK_2_ROLE_ID : CONFIG.RANK_3_ROLE_ID;
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`RU_WATCH.${uid}`).setLabel("👀 Проверяю").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`RU_ACCEPT.${uid}.${targetRoleId}.${fromRank}.${toRank}`).setLabel(`✅ Повысить до ${toRank}`).setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`RU_REJECT.${uid}`).setLabel("❌ Отклонить").setStyle(ButtonStyle.Danger)
      );
      await logCh.send({ content: `📋 Заявка на повышение от <@${uid}>`, embeds: [emb], components: [row] });
      return i.reply({ content: "✅ Заявка на повышение отправлена!", ephemeral: true });
    }

    if (i.isButton() && i.customId.startsWith("RU_WATCH.")) {
      const emb = EmbedBuilder.from(i.message.embeds[0]);
      emb.setFields(emb.data.fields.map(f => f.name === "📊 Статус" ? { name: "📊 Статус", value: `👀 Проверяет: ${i.user.username}` } : f));
      return i.update({ embeds: [emb] });
    }

    if (i.isButton() && i.customId.startsWith("RU_ACCEPT.")) {
      const parts = i.customId.split(".");
      const uid = parts[1]; const roleId = parts[2]; const fromRank = parts[3]; const toRank = parts[4];
      const target = await i.guild.members.fetch(uid).catch(() => null);
      if (target) {
        const oldRoleId = fromRank === "1" ? CONFIG.ROLE_ACCEPTED_ID : CONFIG.RANK_2_ROLE_ID;
        await target.roles.remove(oldRoleId).catch(() => {});
        await target.roles.add(roleId).catch(() => {});
        target.send(`🎉 Ваша заявка одобрена — вы получили **${toRank} ранг** в META!`).catch(() => {});
      }
      const emb = EmbedBuilder.from(i.message.embeds[0]).setColor("Green");
      emb.setFields(emb.data.fields.map(f => f.name === "📊 Статус" ? { name: "📊 Статус", value: `✅ Одобрил: ${i.user.username}` } : f));
      return i.update({ embeds: [emb], components: [] });
    }

    if (i.isButton() && i.customId.startsWith("RU_REJECT.")) {
      const uid = i.customId.split(".")[1];
      const modal = new ModalBuilder().setCustomId(`RU_REJECTM.${uid}.${i.message.id}`).setTitle("Причина отклонения");
      modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("reason").setLabel("Причина").setStyle(TextInputStyle.Short).setRequired(true)));
      return i.showModal(modal);
    }

    if (i.isModalSubmit() && i.customId.startsWith("RU_REJECTM.")) {
      const [, uid, mid] = i.customId.split(".");
      const reason = i.fields.getTextInputValue("reason");
      const target = await i.guild.members.fetch(uid).catch(() => null);
      const msg    = await i.channel.messages.fetch(mid).catch(() => null);
      if (msg) {
        const emb = EmbedBuilder.from(msg.embeds[0]).setColor("Red");
        emb.setFields(emb.data.fields.map(f => f.name === "📊 Статус" ? { name: "📊 Статус", value: `❌ Отклонил ${i.user.username}: ${reason}` } : f));
        await msg.edit({ embeds: [emb], components: [] });
      }
      if (target) target.send(`❌ Ваша заявка на повышение отклонена: ${reason}`).catch(() => {});
      return i.reply({ content: "✅ Заявка отклонена.", ephemeral: true });
    }

    /* ===== МАГАЗИН ===== */
    if (i.isButton() && i.customId === "shop_btn") {
      return i.reply({ embeds: [new EmbedBuilder().setTitle("🛒 МАГАЗИН META").setDescription("**Магазин временно недоступен.**").setColor("#95a5a6")], ephemeral: true });
    }

    /* ===== СИСТЕМА БАЛЛОВ ===== */
    if (i.isButton() && i.customId === "earn_btn") {
      const sel = new StringSelectMenuBuilder().setCustomId("earnsel").setPlaceholder("Выберите выполненный контракт:");
      EARN_OPTIONS.forEach(o => sel.addOptions(new StringSelectMenuOptionBuilder().setLabel(o.label).setValue(o.value)));
      return i.reply({ content: "Что было сделано?", components: [new ActionRowBuilder().addComponents(sel)], ephemeral: true });
    }

    if (i.isStringSelectMenu() && i.customId === "earnsel") {
      const key = i.values[0];
      const modal = new ModalBuilder().setCustomId(`EARN.${key}`).setTitle("Отчет на Мета Коины");
      modal.addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("e1").setLabel("Ваш ник и статик").setStyle(TextInputStyle.Short)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("e2").setLabel("Ссылка на скриншот").setStyle(TextInputStyle.Short))
      );
      return i.showModal(modal);
    }

    if (i.isModalSubmit() && i.customId.startsWith("EARN.")) {
      const key = i.customId.replace("EARN.", ""); const task = EARN_OPTIONS.find(o => o.value === key); const pts = parseInt(key.split("_")[1]);
      const log = await i.guild.channels.fetch(CONFIG.MAIN_LOG_CHANNEL).catch(() => null);
      if (!log) return i.reply({ content: "❌ Канал логов не найден.", ephemeral: true });
      const emb = new EmbedBuilder().setTitle("🪙 ОТЧЕТ НА МЕТА КОИНЫ").setColor("Yellow").addFields({ name: "👤 Игрок", value: `${i.user}` }, { name: "🛠 Работа", value: task.label }, { name: "📝 Инфо", value: i.fields.getTextInputValue("e1") }, { name: "🔗 Скрин", value: i.fields.getTextInputValue("e2") }, { name: "📊 Статус", value: "⏳ Ожидание" }).setTimestamp();
      const uid = i.user.id;
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`ADMWATCH.${uid}`).setLabel("👀 Смотрю").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`ADMPTS.${uid}.${pts}`).setLabel("✅ Выдать коины").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`ADMNO.${uid}`).setLabel("❌ Отклонить").setStyle(ButtonStyle.Danger)
      );
      await log.send({ embeds: [emb], components: [row] });
      return i.reply({ content: "✅ Отчет успешно отправлен!", ephemeral: true });
    }

    if (i.isButton() && i.customId.startsWith("ADMPTS.")) {
      const [, uid, pts] = i.customId.split("."); addPoints(uid, parseInt(pts));
      const target = await i.guild.members.fetch(uid).catch(() => null);
      if (target) target.send(`✅ Ваш отчет одобрен! +**${pts}** 🪙 Мета Коинов.`).catch(() => {});
      const emb = EmbedBuilder.from(i.message.embeds[0]).setColor("Green");
      emb.setFields(emb.data.fields.map(f => f.name === "📊 Статус" ? { name: "📊 Статус", value: `✅ Одобрил ${i.user.username}` } : f));
      return i.update({ embeds: [emb], components: [] });
    }

    if (i.isButton() && i.customId === "balance_btn") {
      return i.reply({ content: `🪙 Ваш баланс: **${getPoints(i.user.id)}** Мета Коинов.`, ephemeral: true });
    }

    /* ===== ЗАЯВКА В СЕМЬЮ ===== */
    if (i.isButton() && i.customId === "apply_start") {
      const modal = new ModalBuilder().setCustomId("applyM").setTitle("Анкета в Meta Family");
      modal.addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("a1").setLabel("Имя в жизни и возраст").setStyle(TextInputStyle.Short)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("a2").setLabel("Ваш ник в игре").setStyle(TextInputStyle.Short)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("a3").setLabel("Почему выбрали нашу семью?").setStyle(TextInputStyle.Paragraph)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("a4").setLabel("Почему ушли с предыдущей семьи?").setStyle(TextInputStyle.Paragraph)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("a5").setLabel("Баны/Откаты спешик/тяга/сайга").setStyle(TextInputStyle.Paragraph))
      );
      return i.showModal(modal);
    }

    if (i.isModalSubmit() && i.customId === "applyM") {
      const log = await i.guild.channels.fetch(CONFIG.MAIN_LOG_CHANNEL).catch(() => null);
      if (!log) return i.reply({ content: "❌ Канал заявок не найден.", ephemeral: true });
      const uid = i.user.id;
      const emb = new EmbedBuilder()
        .setTitle("📩 НОВАЯ ЗАЯВКА В META").setColor("Red").setThumbnail(i.user.displayAvatarURL()).setImage(CONFIG.IMAGE)
        .addFields(
          { name: "👤 Игрок", value: `${i.user}` },
          { name: "📝 Имя и возраст", value: i.fields.getTextInputValue("a1") },
          { name: "🎮 Ник в игре", value: i.fields.getTextInputValue("a2") },
          { name: "❓ Почему к нам", value: i.fields.getTextInputValue("a3") },
          { name: "↩️ Уход из прошлой", value: i.fields.getTextInputValue("a4") },
          { name: "⚠️ Читы/Откаты", value: i.fields.getTextInputValue("a5") },
          { name: "📊 Статус", value: "⏳ Ожидание" }
        ).setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`ADMWATCH.${uid}`).setLabel("👀 Смотрю").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`ADMFAM.${uid}`).setLabel("✅ Принять сразу").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`ADMCALL.${uid}`).setLabel("📞 Вызвать на обзвон").setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(`ADMNO.${uid}`).setLabel("❌ Отказать").setStyle(ButtonStyle.Danger)
      );
      await log.send({ content: `Заявка от <@${uid}>`, embeds: [emb], components: [row] });
      return i.reply({ content: "✅ Ваша анкета успешно отправлена!", ephemeral: true });
    }

    /* ===== УПРАВЛЕНИЕ РЕКРУТИНГОМ (КНОПКИ АДМИНОВ) ===== */
    if (i.isButton() && i.customId.startsWith("ADMTIER.")) {
      const [, uid, tierNum] = i.customId.split(".");
      const target = await i.guild.members.fetch(uid).catch(() => null);
      if (target) {
        await target.roles.remove(Object.values(CAPT_CONFIG.TIERS)).catch(() => {});
        const role = CAPT_CONFIG.TIERS[tierNum];
        if (role) await target.roles.add(role).catch(() => {});
        if (!db.tierCooldowns) db.tierCooldowns = {};
        db.tierCooldowns[uid] = Date.now(); save();
        target.send(`🎯 Руководство Meta одобрило тебе **Tier ${tierNum}**! ${tierNum === "1" ? "\nКрасава ты тир 1!" : ""}`).catch(() => {});
      }
      const emb = EmbedBuilder.from(i.message.embeds[0]).setColor("Green");
      emb.setFields(emb.data.fields.map(f => f.name === "📊 Статус" ? { name: "📊 Статус", value: `✅ Одобрил ${i.user.username}` } : f));
      return i.update({ embeds: [emb], components: [] });
    }

    if (i.isButton() && i.customId.startsWith("ADMFAM.")) {
      const uid = i.customId.split(".")[1];
      const target = await i.guild.members.fetch(uid).catch(() => null);
      
      // Запускаем удаление ветки обзвона (если она существовала)
      await scheduleThreadDeletion(i.guild, uid);

      if (target) {
        await target.roles.add(CONFIG.ROLE_ACCEPTED_ID).catch(() => {});
        await target.roles.add("1520503870420287578").catch(() => {});
        target.send("🎉 Поздравляем! Вы приняты в семью **Meta**! Вам выдан 1 ранг.").catch(() => {});
      }
      const plainLogChannel = await i.guild.channels.fetch("1520495201464881214").catch(() => null);
      if (plainLogChannel) await plainLogChannel.send(`Администратор ${i.user} принял игрока <@${uid}>.`);

      if (!db.accepts) db.accepts = {};
      if (!db.accepts[i.user.id]) db.accepts[i.user.id] = [];
      db.accepts[i.user.id].push(Date.now()); save();

      const emb = EmbedBuilder.from(i.message.embeds[0]).setColor("Green");
      emb.setFields(emb.data.fields.map(f => f.name === "📊 Статус" ? { name: "📊 Статус", value: `✅ Принял: ${i.user.username}` } : f));
      return i.update({ embeds: [emb], components: [] });
    }

    if (i.isButton() && i.customId.startsWith("ADMCALL.")) {
      const uid = i.customId.split(".")[1];
      const menu = new StringSelectMenuBuilder()
        .setCustomId(`CALL_CHAN_SEL.${uid}.${i.message.id}`)
        .setPlaceholder("Выберите голосовой канал обзвона")
        .addOptions([
          new StringSelectMenuOptionBuilder().setLabel("Голосовой канал 1").setValue("1520394576999747681"),
          new StringSelectMenuOptionBuilder().setLabel("Голосовой канал 2").setValue("1520394576999747680"),
          new StringSelectMenuOptionBuilder().setLabel("Голосовой канал 3").setValue("1520766809232506981"),
          new StringSelectMenuOptionBuilder().setLabel("Голосовой канал 4").setValue("1520766839687217263")
        ]);
      return i.reply({ content: "👉 Выберите голосовой канал для кандидата:", components: [new ActionRowBuilder().addComponents(menu)], ephemeral: true });
    }

    if (i.isStringSelectMenu() && i.customId.startsWith("CALL_CHAN_SEL.")) {
      const [, uid, mid] = i.customId.split("."); const voiceChannelId = i.values[0];
      const target = await i.guild.members.fetch(uid).catch(() => null);
      const origMsg = await i.channel.messages.fetch(mid).catch(() => null);

      await openInterviewChannels(i.guild, uid);
      if (target) target.send(`📞 Ваша заявка рассмотрена! Вас ожидают в голосовом канале: <#${voiceChannelId}>. Зайдите в течение 7 минут.`).catch(() => {});

      let thread = null;
      if (i.channel.type === ChannelType.GuildText || i.channel.type === ChannelType.GuildNews) {
        thread = await i.channel.threads.create({
          name: `Обзвон - ${target ? target.user.username : uid}`,
          autoArchiveDuration: 60,
          reason: 'Обзвон кандидата'
        }).catch(() => null);
      }

      if (thread) {
        interviewThreads.set(uid, thread.id); // Записываем ID ветки в карту
        await thread.members.add(i.user.id).catch(() => {});
        if (target) await thread.members.add(target.id).catch(() => {});
        await thread.send(`👋 Приветствуем! В этой автоматической ветке проходит координация.\nКандидат: <@${uid}>\nРекрутер: ${i.user}\n👉 **Немедленно перейдите в войс:** <#${voiceChannelId}>`);
      }

      if (origMsg) {
        const emb = EmbedBuilder.from(origMsg.embeds[0]).setColor("Purple");
        emb.setFields(emb.data.fields.map(f => f.name === "📊 Статус" ? { name: "📊 Статус", value: `📞 На обзвоне у ${i.user.username} (<#${voiceChannelId}>)` } : f));
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`ADMFAM.${uid}`).setLabel("✅ Принять").setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId(`ADMCALLOFF.${uid}`).setLabel("🔴 Закончить обзвон").setStyle(ButtonStyle.Danger),
          new ButtonBuilder().setCustomId(`ADMNO.${uid}`).setLabel("❌ Отказать").setStyle(ButtonStyle.Danger)
        );
        await origMsg.edit({ embeds: [emb], components: [row] }).catch(() => {});
      }
      return i.update({ content: `✅ Создана ветка обзвона: ${thread ? `<#${thread.id}>` : "ошибка"}`, components: [] });
    }

    if (i.isButton() && i.customId.startsWith("ADMCALLOFF.")) {
      const uid = i.customId.split(".")[1];
      await closeInterviewChannels(i.guild, uid);

      // Запускаем автоудаление ветки обзвона через 10 минут, так как рекрутер отключил / закончил процесс
      await scheduleThreadDeletion(i.guild, uid);

      const emb = EmbedBuilder.from(i.message.embeds[0]).setColor("Orange");
      emb.setFields(emb.data.fields.map(f => f.name === "📊 Статус" ? { name: "📊 Статус", value: "🔴 Обзвон завершен. Ожидает вердикта" } : f));
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`ADMFAM.${uid}`).setLabel("✅ Принять").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`ADMNO.${uid}`).setLabel("❌ Отказать").setStyle(ButtonStyle.Danger)
      );
      return i.update({ embeds: [emb], components: [row] });
    }

    if (i.isButton() && i.customId.startsWith("ADMNO.")) {
      const uid = i.customId.split(".")[1];
      const modal = new ModalBuilder().setCustomId(`REJM.${uid}.${i.message.id}`).setTitle("Причина отказа");
      modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("reason").setLabel("Почему отказ?").setStyle(TextInputStyle.Short).setRequired(true)));
      return i.showModal(modal);
    }

    if (i.isModalSubmit() && i.customId.startsWith("REJM.")) {
      const [, uid, mid] = i.customId.split("."); const reason = i.fields.getTextInputValue("reason");
      const target = await i.guild.members.fetch(uid).catch(() => null);
      const msg    = await i.channel.messages.fetch(mid).catch(() => null);

      // Кандидату отказано, запускаем удаление ветки через 10 минут
      await scheduleThreadDeletion(i.guild, uid);

      if (msg) {
        const emb = EmbedBuilder.from(msg.embeds[0]).setColor("Red");
        emb.setFields(emb.data.fields.map(f => f.name === "📊 Статус" ? { name: "📊 Статус", value: `❌ Отказал ${i.user.username}. Причина: ${reason}` } : f));
        await msg.edit({ embeds: [emb], components: [] });
      }
      if (target) target.send(`❌ Ваша заявка отклонена. Причина: ${reason}`).catch(() => {});
      return i.reply({ content: "✅ Отказ оформлен.", ephemeral: true });
    }

    /* ===== КАПТ СИСТЕМА ===== */
    const getTier = m => {
      if (!m || !m.roles) return "tier3";
      if (m.roles.cache.has(CAPT_CONFIG.TIERS["1"])) return "tier1";
      if (m.roles.cache.has(CAPT_CONFIG.TIERS["2"])) return "tier2";
      return "tier3";
    };
    const rmCapt = id => {
      currentCapt.tier1 = currentCapt.tier1.filter(u => u !== id);
      currentCapt.tier2 = currentCapt.tier2.filter(u => u !== id);
      currentCapt.tier3 = currentCapt.tier3.filter(u => u !== id);
      currentCapt.subs  = currentCapt.subs.filter(u => u !== id);
    };

    if (i.isButton() && i.customId.startsWith("capt_")) {
      const uid = i.user.id;
      if (i.customId === "capt_plus")  { rmCapt(uid); currentCapt[getTier(i.member)].push(uid); await i.update({ embeds: [buildCaptEmbed()] }); }
      if (i.customId === "capt_sub")   { rmCapt(uid); currentCapt.subs.push(uid); await i.update({ embeds: [buildCaptEmbed()] }); }
      if (i.customId === "capt_minus") { rmCapt(uid); await i.update({ embeds: [buildCaptEmbed()] }); }
      if (i.customId === "capt_force") {
        if (!CONFIG.ADMIN_ROLES.some(r => i.member.roles.cache.has(r))) return i.reply({ content: "❌ Нет прав.", ephemeral: true });
        const modal = new ModalBuilder().setCustomId("captforceM").setTitle("Вписать игрока");
        modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("tid").setLabel("Discord ID игрока").setStyle(TextInputStyle.Short)));
        return i.showModal(modal);
      }
      if (i.customId === "capt_remove") {
        if (!CONFIG.ADMIN_ROLES.some(r => i.member.roles.cache.has(r))) return i.reply({ content: "❌ Нет прав.", ephemeral: true });
        const modal = new ModalBuilder().setCustomId("captremoveM").setTitle("Удалить с капта");
        modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("tid").setLabel("Discord ID").setStyle(TextInputStyle.Short)));
        return i.showModal(modal);
      }
    }

    if (i.isModalSubmit() && i.customId === "captforceM") {
      const tid = i.fields.getTextInputValue("tid"); const tm = await i.guild.members.fetch(tid).catch(() => null);
      if (!tm) return i.reply({ content: "❌ Игрок не найден.", ephemeral: true });
      rmCapt(tid); currentCapt[getTier(tm)].push(tid);
      await i.message.edit({ embeds: [buildCaptEmbed()] });
      return i.reply({ content: "✅ Игрок вписан.", ephemeral: true });
    }

    if (i.isModalSubmit() && i.customId === "captremoveM") {
      rmCapt(i.fields.getTextInputValue("tid"));
      await i.message.edit({ embeds: [buildCaptEmbed()] });
      return i.reply({ content: "✅ Игрок удален.", ephemeral: true });
    }

    /* ===== ЕЖЕНЕДЕЛЬНЫЕ ОТЧЕТЫ ===== */
    if (i.isButton() && i.customId === "WREPORTBTN") {
      const modal = new ModalBuilder().setCustomId("WREPORTM").setTitle("Еженедельный отчет");
      modal.addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("wrphoto").setLabel("Ссылка на скриншоты").setStyle(TextInputStyle.Short)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("wraccepted").setLabel("Кого приняли/Что сделали").setStyle(TextInputStyle.Paragraph)),
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("wrdone").setLabel("Итоги за неделю").setStyle(TextInputStyle.Paragraph))
      );
      return i.showModal(modal);
    }

    if (i.isModalSubmit() && i.customId === "WREPORTM") {
      const repCh = await i.guild.channels.fetch(CONFIG.REPORT_LOG_CHANNEL).catch(() => null);
      if (!repCh) return i.reply({ content: "❌ Канал отчётов не найден.", ephemeral: true });
      const emb = new EmbedBuilder().setTitle("📋 НОВЫЙ ЕЖЕНЕДЕЛЬНЫЙ ОТЧЕТ").setColor("#5865F2").addFields({ name: "👤 Автор", value: `${i.user}` }, { name: "🔗 Скриншоты", value: i.fields.getTextInputValue("wrphoto") }, { name: "👥 Работа", value: i.fields.getTextInputValue("wraccepted") }, { name: "📊 Итог", value: i.fields.getTextInputValue("wrdone") }, { name: "📊 Статус", value: "⏳ Ожидает проверки" }).setTimestamp();
      const uid = i.user.id;
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`WRWATCH.${uid}`).setLabel("👀 Проверяю").setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`WROK.${uid}`).setLabel("✅ Принять").setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`WRFINE1.${uid}`).setLabel("⚠️ Штраф 1").setStyle(ButtonStyle.Danger)
      );
      await repCh.send({ embeds: [emb], components: [row] });
      const threeDaysAgo = Date.now() - (3 * 24 * 60 * 60 * 1000);
      const userAccepts = (db.accepts && db.accepts[uid] ? db.accepts[uid] : []).filter(t => t >= threeDaysAgo).length;
      let replyText = "✅ Отчет отправлен руководству!";
      if (userAccepts === 0) replyText += "\n\n🤖 **Ответ бота:** оо братан вот это ты постарался на рекруте респект и уважуха за то что принял 0 человек спасибо.";
      else if (userAccepts >= 8) replyText += "\n\n🤖 **Ответ бота:** красава норма выполнена тебя ожидают нормальные чаевые!";
      else replyText += `\n\n🤖 **Ответ бота:** Брат, ты принял всего ${userAccepts} чел. Норма — 8 человек. Твоя зп будет меньше!`;
      return i.reply({ content: replyText, ephemeral: true });
    }

    if (i.isButton() && i.customId.startsWith("WRWATCH.")) {
      const emb = EmbedBuilder.from(i.message.embeds[0]);
      emb.setFields(emb.data.fields.map(f => f.name === "📊 Статус" ? { name: "📊 Статус", value: `👀 Проверяет: ${i.user.username}` } : f));
      return i.update({ embeds: [emb] });
    }

    if (i.isButton() && i.customId.startsWith("WROK.")) {
      const uid = i.customId.split(".")[1]; const target = await i.guild.members.fetch(uid).catch(() => null);
      if (target) target.send("✅ Ваш еженедельный отчет принят руководством META!").catch(() => {});
      const emb = EmbedBuilder.from(i.message.embeds[0]).setColor("Green");
      emb.setFields(emb.data.fields.map(f => f.name === "📊 Статус" ? { name: "📊 Статус", value: `✅ Принял: ${i.user.username}` } : f));
      return i.update({ embeds: [emb], components: [] });
    }

    /* ===== AFK / ОТПУСК ===== */
    if (i.isButton() && i.customId === "afk_on") {
      const botHighestRole = i.guild.members.me.roles.highest;
      const rolesToRemove = i.member.roles.cache.filter(r => r.id !== i.guild.id && !r.managed && r.position < botHighestRole.position).map(r => r.id);
      afkdb.roles[i.user.id] = rolesToRemove; saveAfk();
      if (rolesToRemove.length > 0) await i.member.roles.remove(rolesToRemove).catch(() => {});
      await i.member.roles.add(CONFIG.VACATION_ROLE).catch(() => {});
      return i.reply({ content: "🌙 Вы ушли в AFK. Роли временно сняты.", ephemeral: true });
    }

    if (i.isButton() && i.customId === "afk_off") {
      const saved = afkdb.roles[i.user.id];
      if (!saved || !Array.isArray(saved)) return i.reply({ content: "❌ Вы не находились в AFK статусе.", ephemeral: true });
      await i.member.roles.add(saved).catch(() => {});
      await i.member.roles.remove(CONFIG.VACATION_ROLE).catch(() => {});
      delete afkdb.roles[i.user.id]; saveAfk();
      return i.reply({ content: "✅ С возвращением! Роли возвращены.", ephemeral: true });
    }

    if (i.isButton() && i.customId === "afk_vacation") {
      return i.reply({ content: "🏖 Для оформления отпуска обратитесь к руководству семьи.", ephemeral: true });
    }

  } catch (e) {
    console.error("❌ Критическая ошибка в interaction:", e);
  }
});

/* ==========================================================================
   ================= ВЕБ-СЕРВЕР И АДМИН-ПАНЕЛЬ УПРАВЛЕНИЯ ==================
   ========================================================================== */
const app = express();
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());

app.get("/", (req, res) => {
  const input = (name, val, label) => `
    <div style="margin-bottom:15px; text-align:left;">
      <label style="display:block; color:#00d4ff; font-weight:bold; margin-bottom:5px;">${label}</label>
      <input type="text" name="${name}" value="${val}" style="width:100%; padding:10px; background:#1e1e24; color:#fff; border:1px solid #444; border-radius:5px;" required>
    </div>`;

  res.send(`
    <html>
      <head>
        <meta charset="utf-8"><title>Панель Управления Meta Famq</title>
        <style>
          body { background:#2b2d31; color:#fff; font-family:sans-serif; padding:20px; text-align:center; }
          .container { max-width: 800px; margin: 0 auto; background: #313338; padding: 30px; border-radius: 10px; }
          h1 { color: #5865F2; } h2 { border-bottom: 2px solid #5865F2; padding-bottom: 10px; text-align: left; }
          .btn { background: #5865F2; color: #fff; padding: 15px; border: none; width: 100%; font-size: 18px; font-weight: bold; cursor: pointer; border-radius: 5px; margin-top: 20px; }
          .success { background: #2ecc71; padding: 15px; border-radius: 5px; margin-bottom: 20px; font-weight: bold; }
        </style>
      </head>
      <body>
        <div class="container">
          <h1>⚙️ Панель Управления Ботом</h1>
          ${req.query.s ? '<div class="success">✅ Настройки успешно сохранены!</div>' : ''}
          <form method="POST" action="/save">
            <h2>🌍 Базовые настройки</h2>
            ${input("META_IMAGE", CONFIG.IMAGE, "Ссылка на картинку бота")}
            ${input("ADMIN_ROLES", CONFIG.ADMIN_ROLES.join(", "), "Роли Администраторов (ID через запятую)")}
            <h2>📂 Настройки ID Каналов</h2>
            ${input("COMMAND_CHANNEL_ID", CONFIG.COMMAND_CHANNEL_ID, "Канал Заявок")}
            ${input("MAIN_LOG_CHANNEL", CONFIG.MAIN_LOG_CHANNEL, "Главный канал Логов")}
            ${input("REPORT_LOG_CHANNEL", CONFIG.REPORT_LOG_CHANNEL, "Канал Логов Отчетов")}
            ${input("AFK_LOG_CHANNEL", CONFIG.AFK_LOG_CHANNEL, "Канал Логов AFK")}
            ${input("AFK_COMMAND_CHANNEL", CONFIG.AFK_COMMAND_CHANNEL, "Канал для команды /afk")}
            ${input("NEWS_CHANNEL_ID", CONFIG.NEWS_CHANNEL_ID, "Канал Новости")}
            ${input("TIER_CHANNEL_ID", CONFIG.TIER_CHANNEL_ID, "Канал Получения Тира")}
            ${input("POINTS_CHANNEL_ID", CONFIG.POINTS_CHANNEL_ID, "Канал Баллов")}
            ${input("RANKUP_LOG_CHANNEL", CONFIG.RANKUP_LOG_CHANNEL, "Канал Логов Повышений")}
            ${input("INTERVIEW_CHANNELS", CONFIG.INTERVIEW_CHANNELS.join(", "), "Каналы Обзвона (через запятую)")}
            <h2>⚔️ Настройки Каптов</h2>
            ${input("CAPT_CHANNEL_ID", CAPT_CONFIG.CHANNEL_ID, "Канал сбора на капт")}
            ${input("TIER_1_ROLE", CAPT_CONFIG.TIERS["1"], "Роль Tier 1")}
            ${input("TIER_2_ROLE", CAPT_CONFIG.TIERS["2"], "Роль Tier 2")}
            ${input("TIER_3_ROLE", CAPT_CONFIG.TIERS["3"], "Роль Tier 3")}
            <h2>🎭 Настройки ID Ролей</h2>
            ${input("ROLE_ACCEPTED_ID", CONFIG.ROLE_ACCEPTED_ID, "Роль 'Принят в семью' (1 ранг)")}
            ${input("RANK_2_ROLE_ID", CONFIG.RANK_2_ROLE_ID, "Роль 2 ранга")}
            ${input("RANK_3_ROLE_ID", CONFIG.RANK_3_ROLE_ID, "Роль 3 ранга")}
            ${input("VACATION_ROLE", CONFIG.VACATION_ROLE, "Роль Отпуска/AFK")}
            <button class="btn" type="submit">💾 СОХРАНИТЬ И ПРИМЕНИТЬ</button>
          </form>
        </div>
      </body>
    </html>
  `);
});

app.post("/save", (req, res) => {
  const b = req.body;
  CONFIG.IMAGE = b.META_IMAGE; CONFIG.TIER_IMAGE = b.META_IMAGE; CAPT_CONFIG.IMAGE_URL = b.META_IMAGE;
  CONFIG.COMMAND_CHANNEL_ID = b.COMMAND_CHANNEL_ID; CONFIG.MAIN_LOG_CHANNEL = b.MAIN_LOG_CHANNEL; CONFIG.REPORT_LOG_CHANNEL = b.REPORT_LOG_CHANNEL;
  CONFIG.AFK_LOG_CHANNEL = b.AFK_LOG_CHANNEL; CONFIG.AFK_COMMAND_CHANNEL = b.AFK_COMMAND_CHANNEL; CONFIG.NEWS_CHANNEL_ID = b.NEWS_CHANNEL_ID;
  CONFIG.TIER_CHANNEL_ID = b.TIER_CHANNEL_ID; CONFIG.POINTS_CHANNEL_ID = b.POINTS_CHANNEL_ID; CONFIG.RANKUP_LOG_CHANNEL = b.RANKUP_LOG_CHANNEL;
  CONFIG.ROLE_ACCEPTED_ID = b.ROLE_ACCEPTED_ID; CONFIG.RANK_2_ROLE_ID = b.RANK_2_ROLE_ID; CONFIG.RANK_3_ROLE_ID = b.RANK_3_ROLE_ID; CONFIG.VACATION_ROLE = b.VACATION_ROLE;
  CAPT_CONFIG.CHANNEL_ID = b.CAPT_CHANNEL_ID; CAPT_CONFIG.TIERS["1"] = b.TIER_1_ROLE; CAPT_CONFIG.TIERS["2"] = b.TIER_2_ROLE; CAPT_CONFIG.TIERS["3"] = b.TIER_3_ROLE;
  CONFIG.ADMIN_ROLES = b.ADMIN_ROLES.split(",").map(s => s.trim()).filter(s => s.length > 0);
  CONFIG.INTERVIEW_CHANNELS = b.INTERVIEW_CHANNELS.split(",").map(s => s.trim()).filter(s => s.length > 0);
  saveWebConfig();
  res.redirect("/?s=1");
});

app.listen(3000, () => console.log("🌐 Сайт админ-панели запущен на http://localhost:3000"));

client.login(process.env.TOKEN);