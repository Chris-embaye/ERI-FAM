/* ═══════════════════════════════════════════════════════════════
   ENGLISH SCHOOL — for adult (parent) accounts
   Step-by-step English for Tigrinya speakers.

   Every word is shown in the three-line form:
       English   /   Tigrinya in English letters   /   Tigrinya

   Units whose `source` starts with "src:" pull their words from the
   app's existing VOCAB at run time, so those stay a single source of
   truth and cannot drift. Units with "new:" use the list below.
   Entries marked new:true were authored for this feature and have NOT
   been checked by a native speaker — the UI flags them so they can be
   verified before they are taught as fact.
   ═══════════════════════════════════════════════════════════════ */
const ES_LEVELS = {"1": "First words", "2": "People", "3": "Home", "4": "The world", "5": "Doing things", "6": "Talking one on one"};

const ES_NEW_WORDS = {
 "house": [
  {
   "en": "House / Home",
   "rom": "Geza",
   "ti": "ገዛ",
   "new": false,
   "geez": "ሃውስ",
   "src": "book"
  },
  {
   "en": "Room",
   "rom": "Kifli",
   "ti": "ክፍሊ",
   "new": false,
   "geez": "ሩም",
   "src": "book"
  },
  {
   "en": "Door",
   "rom": "Ma'tso",
   "ti": "ማዕጾ",
   "new": false,
   "geez": "ዶር",
   "src": "book"
  },
  {
   "en": "Window",
   "rom": "Meskot",
   "ti": "መስኮት",
   "new": false,
   "geez": "ዊንዶ",
   "src": "book"
  },
  {
   "en": "Kitchen",
   "rom": "Kishne",
   "ti": "ክሽነ",
   "new": false,
   "geez": "ኪችን",
   "src": "book"
  },
  {
   "en": "Bedroom",
   "rom": "Medekisi",
   "ti": "መደቀሲ",
   "new": false,
   "src": "chris",
   "check": true
  },
  {
   "en": "Bathroom / Toilet",
   "rom": "Banyo",
   "ti": "ባኞ",
   "new": false,
   "geez": "ባዝሩም",
   "src": "book"
  },
  {
   "en": "Roof",
   "rom": "Nahsi",
   "ti": "ናሕሲ",
   "new": false,
   "ask": true,
   "src": "chris"
  },
  {
   "en": "Wall",
   "rom": "Mendek",
   "ti": "መንደቕ",
   "new": false,
   "src": "chris"
  },
  {
   "en": "Floor",
   "rom": "Welel",
   "ti": "ወለል",
   "new": false,
   "geez": "ፍሎር",
   "src": "book"
  },
  {
   "en": "Stairs",
   "rom": "Dereja",
   "ti": "ደረጃ",
   "new": false,
   "src": "chris",
   "check": true
  },
  {
   "en": "Gate / Compound",
   "rom": "Gate / Keyla",
   "ti": "ኬላ",
   "new": false,
   "src": "chris",
   "english": true,
   "check": true
  }
 ],
 "furniture": [
  {
   "en": "Bed",
   "rom": "Arat",
   "ti": "ዓራት",
   "new": false,
   "geez": "ቤድ",
   "src": "book"
  },
  {
   "en": "Chair",
   "rom": "Wenber",
   "ti": "ወንበር",
   "new": false,
   "geez": "ቸር",
   "src": "book"
  },
  {
   "en": "Table",
   "rom": "Tawla",
   "ti": "ጣውላ",
   "new": false,
   "geez": "ቴይብል",
   "src": "book"
  },
  {
   "en": "Cupboard / Shelf",
   "rom": "Kebhi / Armadyo",
   "ti": "ከብሒ / ኣርማድዮ",
   "new": false,
   "ask": true,
   "src": "chris"
  },
  {
   "en": "Mirror",
   "rom": "Mestyat",
   "ti": "መስትያት",
   "new": false,
   "geez": "ሚረር",
   "src": "book"
  },
  {
   "en": "Lamp / Light",
   "rom": "Mebrahti",
   "ti": "መብራህቲ",
   "new": false,
   "geez": "ላምፕ",
   "src": "book"
  },
  {
   "en": "Blanket",
   "rom": "Koborta",
   "ti": "ኮቦርታ",
   "new": false,
   "src": "chris"
  },
  {
   "en": "Pillow",
   "rom": "Meteras",
   "ti": "መተራስ",
   "new": false,
   "src": "chris",
   "check": true
  },
  {
   "en": "Carpet / Mat",
   "rom": "Mentsaf",
   "ti": "ምንጻፍ",
   "new": false,
   "src": "chris"
  },
  {
   "en": "Broom",
   "rom": "Mekoster",
   "ti": "መኮስተር",
   "new": false,
   "src": "chris",
   "check": true
  },
  {
   "en": "Key",
   "rom": "Meftih",
   "ti": "መፍትሕ",
   "new": false,
   "geez": "ኪ",
   "src": "book"
  },
  {
   "en": "Clock / Watch",
   "rom": "Se'at",
   "ti": "ሰዓት",
   "new": false,
   "geez": "ክሎክ",
   "src": "book"
  }
 ],
 "kitchen": [
  {
   "en": "Water",
   "rom": "May",
   "ti": "ማይ",
   "new": false,
   "geez": "ዎተር",
   "src": "book"
  },
  {
   "en": "Fire",
   "rom": "Hawi",
   "ti": "ሓዊ",
   "new": false,
   "geez": "ፋየር",
   "src": "book"
  },
  {
   "en": "Pot",
   "rom": "Disti",
   "ti": "ድስቲ",
   "new": false,
   "geez": "ፖት",
   "src": "book"
  },
  {
   "en": "Plate",
   "rom": "Sehan",
   "ti": "ሰሓን",
   "new": false,
   "geez": "ፕለይት",
   "src": "book"
  },
  {
   "en": "Cup",
   "rom": "Kubaya",
   "ti": "ኩባያ",
   "new": false,
   "geez": "ካፕ",
   "src": "chris"
  },
  {
   "en": "Glass",
   "rom": "Birchqo / Tirmuz",
   "ti": "ብርጭቆ / ጥርሙዝ",
   "new": false,
   "geez": "ግላስ",
   "src": "chris"
  },
  {
   "en": "Spoon",
   "rom": "Manka",
   "ti": "ማንካ",
   "new": false,
   "geez": "ስፑን",
   "src": "book"
  },
  {
   "en": "Knife",
   "rom": "Kara",
   "ti": "ካራ",
   "new": false,
   "geez": "ናይፍ",
   "src": "book"
  },
  {
   "en": "Fork",
   "rom": "Farketa",
   "ti": "ፋርኬታ",
   "new": false,
   "geez": "ፎርክ",
   "src": "book"
  },
  {
   "en": "Salt",
   "rom": "Chew",
   "ti": "ጨው",
   "new": false,
   "geez": "ሶልት",
   "src": "book"
  },
  {
   "en": "Bread",
   "rom": "Bani",
   "ti": "ባኒ",
   "new": false,
   "geez": "ብረድ",
   "src": "book"
  },
  {
   "en": "Milk",
   "rom": "Tseba",
   "ti": "ጸባ",
   "new": false,
   "geez": "ሚልክ",
   "src": "book"
  },
  {
   "en": "Coffee",
   "rom": "Bun",
   "ti": "ቡን",
   "new": false,
   "geez": "ኮፊ",
   "src": "book"
  },
  {
   "en": "Tea",
   "rom": "Shahi",
   "ti": "ሻሂ",
   "new": false,
   "geez": "ቲ",
   "src": "book"
  },
  {
   "en": "Sugar",
   "rom": "Shkor",
   "ti": "ሽኮር",
   "new": false,
   "geez": "ሹገር",
   "src": "book"
  },
  {
   "en": "Oil",
   "rom": "Zeyti",
   "ti": "ዘይቲ",
   "new": false,
   "src": "chris"
  },
  {
   "en": "Egg",
   "rom": "Inquaqho",
   "ti": "እንቋቕሖ",
   "new": false,
   "geez": "ኤግ",
   "src": "book"
  },
  {
   "en": "Meat",
   "rom": "Siga",
   "ti": "ስጋ",
   "new": false,
   "geez": "ሚት",
   "src": "book"
  }
 ],
 "clothes": [
  {
   "en": "Clothes",
   "rom": "Kidan",
   "ti": "ክዳን",
   "new": false,
   "geez": "ክሎዝስ",
   "src": "book"
  },
  {
   "en": "Shirt",
   "rom": "Kamisha",
   "ti": "ካሚሻ",
   "new": false,
   "geez": "ሸርት",
   "src": "chris"
  },
  {
   "en": "Trousers",
   "rom": "Sre",
   "ti": "ስረ",
   "new": false,
   "ask": true,
   "src": "chris"
  },
  {
   "en": "Dress",
   "rom": "Qemis",
   "ti": "ቀሚስ",
   "new": false,
   "src": "chris"
  },
  {
   "en": "Shoes",
   "rom": "Sa'ni",
   "ti": "ሳእኒ",
   "new": false,
   "geez": "ሹዝ",
   "src": "book"
  },
  {
   "en": "Socks",
   "rom": "Kalsi",
   "ti": "ካልሲ",
   "new": false,
   "src": "chris"
  },
  {
   "en": "Hat / Cap",
   "rom": "Qob'e",
   "ti": "ቆብዕ",
   "new": false,
   "geez": "ሃት",
   "src": "book"
  },
  {
   "en": "Jacket / Coat",
   "rom": "Jacket",
   "ti": "ጃኬት",
   "new": false,
   "src": "chris",
   "english": true
  },
  {
   "en": "Belt",
   "rom": "Qulfi",
   "ti": "ቁልፊ",
   "new": false,
   "src": "chris",
   "check": true
  },
  {
   "en": "Shawl (traditional)",
   "rom": "Netsela",
   "ti": "ነጸላ",
   "new": false,
   "ask": true,
   "src": "chris"
  },
  {
   "en": "Shawl (general)",
   "rom": "Shal",
   "ti": "ሻል",
   "new": false,
   "src": "chris"
  }
 ],
 "things": [
  {
   "en": "Phone",
   "rom": "Telefon",
   "ti": "ተሌፎን",
   "new": false,
   "geez": "ፎን",
   "src": "book"
  },
  {
   "en": "Money",
   "rom": "Genzeb / Seldi",
   "ti": "ገንዘብ / ሰልዲ",
   "new": false,
   "geez": "መኒ",
   "src": "book"
  },
  {
   "en": "Bag",
   "rom": "Santa",
   "ti": "ሳንጣ",
   "new": false,
   "geez": "ባግ",
   "src": "book"
  },
  {
   "en": "Book",
   "rom": "Metshaf",
   "ti": "መጽሓፍ",
   "new": false,
   "geez": "ቡክ",
   "src": "book"
  },
  {
   "en": "Pen",
   "rom": "Bir'i",
   "ti": "ብርዒ",
   "new": false,
   "geez": "ፐን",
   "src": "book"
  },
  {
   "en": "Paper",
   "rom": "Wereqet",
   "ti": "ወረቐት",
   "new": false,
   "geez": "ፔፐር",
   "src": "book"
  },
  {
   "en": "Soap",
   "rom": "Samuna",
   "ti": "ሳሙና",
   "new": false,
   "geez": "ሶውፕ",
   "src": "book"
  },
  {
   "en": "Towel",
   "rom": "Fota",
   "ti": "ፎጣ",
   "new": false,
   "geez": "ታወል",
   "src": "book"
  },
  {
   "en": "Medicine",
   "rom": "Medhanit",
   "ti": "መድሃኒት",
   "new": false,
   "geez": "ሜዲሲን",
   "src": "book"
  },
  {
   "en": "Table salt / Market",
   "rom": "Guhaye",
   "ti": "ዕዳጋ",
   "new": false,
   "geez": "ማርኬት",
   "src": "book"
  },
  {
   "en": "Kindergarten",
   "rom": "Mewa'ali qol'u",
   "ti": "መዋዓሊ ቆልዑ",
   "new": false,
   "src": "chris",
   "check": true
  }
 ],
 "doing": [
  {
   "en": "To eat",
   "rom": "Mibla'",
   "ti": "ምብላዕ",
   "new": false,
   "src": "book",
   "geez": "ኢት"
  },
  {
   "en": "To drink",
   "rom": "Mistay",
   "ti": "ምስታይ",
   "new": false,
   "src": "book",
   "geez": "ድሪንክ"
  },
  {
   "en": "To sleep",
   "rom": "Midqas",
   "ti": "ምድቃስ",
   "new": false,
   "src": "book",
   "geez": "ስሊፕ"
  },
  {
   "en": "To go",
   "rom": "Mikhad",
   "ti": "ምኻድ",
   "new": false,
   "src": "book",
   "geez": "ጎ"
  },
  {
   "en": "To come",
   "rom": "Mimtsa'",
   "ti": "ምምጻእ",
   "new": false,
   "src": "book",
   "geez": "ካም"
  },
  {
   "en": "To work",
   "rom": "Sirah / Misrah",
   "ti": "ስራሕ / ምስራሕ",
   "new": false,
   "src": "book",
   "geez": "ወርክ"
  },
  {
   "en": "To read",
   "rom": "Minbab",
   "ti": "ምንባብ",
   "new": false,
   "src": "book",
   "geez": "ሪድ"
  },
  {
   "en": "To write",
   "rom": "Mitshaf",
   "ti": "ምጽሓፍ",
   "new": false,
   "src": "book",
   "geez": "ራይት"
  },
  {
   "en": "To speak",
   "rom": "Mizrab",
   "ti": "ምዝራብ",
   "new": false,
   "src": "book",
   "geez": "ስፒክ"
  },
  {
   "en": "To listen",
   "rom": "Misma'",
   "ti": "ምስማዕ",
   "new": false,
   "src": "book",
   "geez": "ሊሰን"
  },
  {
   "en": "To see",
   "rom": "Mir'ay",
   "ti": "ምርኣይ",
   "new": false,
   "src": "book",
   "geez": "ሲ"
  },
  {
   "en": "To buy",
   "rom": "Mi'dag",
   "ti": "ምዕዳግ",
   "new": false,
   "src": "book",
   "geez": "ባይ"
  },
  {
   "en": "To sell",
   "rom": "Mishat",
   "ti": "ምሻጥ",
   "new": false,
   "src": "book",
   "geez": "ሰል"
  },
  {
   "en": "To wash",
   "rom": "Mihtsab",
   "ti": "ምሕጻብ",
   "new": false,
   "src": "book",
   "geez": "ዋሽ"
  },
  {
   "en": "To cook",
   "rom": "Midlaw migbi",
   "ti": "ምድላው ምግቢ",
   "new": false,
   "src": "book",
   "geez": "ኩክ"
  },
  {
   "en": "To open",
   "rom": "Mikhfat / Kfut",
   "ti": "ምኽፋት / ክፉት",
   "new": false,
   "src": "book",
   "geez": "ኦፐን"
  },
  {
   "en": "To close",
   "rom": "Mi'tsaw",
   "ti": "ምዕጻው",
   "new": false,
   "src": "book",
   "geez": "ክሎዝ"
  },
  {
   "en": "To sit",
   "rom": "Miqmat",
   "ti": "ምቕማጥ",
   "new": false,
   "src": "book",
   "geez": "ሲት"
  },
  {
   "en": "To run",
   "rom": "Miguyay",
   "ti": "ምጉያይ",
   "new": false,
   "src": "book",
   "geez": "ራን"
  },
  {
   "en": "To help",
   "rom": "Mihgaz / Hagez",
   "ti": "ምሕጋዝ / ሓገዝ",
   "new": false,
   "src": "book",
   "geez": "ሄልፕ"
  },
  {
   "en": "To learn / teach",
   "rom": "Mimhar",
   "ti": "ምምሃር",
   "new": false,
   "src": "book",
   "geez": "ለርን"
  }
 ],
 "time": [
  {
   "en": "Today",
   "rom": "Lomi",
   "ti": "ሎሚ",
   "new": false,
   "geez": "ቱዴይ",
   "src": "book"
  },
  {
   "en": "Tomorrow",
   "rom": "Tsibah",
   "ti": "ጽባሕ",
   "new": false,
   "geez": "ቱሞሮው",
   "src": "book"
  },
  {
   "en": "Yesterday",
   "rom": "Timali",
   "ti": "ትማሊ",
   "new": false,
   "geez": "የስተርዴይ",
   "src": "book"
  },
  {
   "en": "Now",
   "rom": "Hiji",
   "ti": "ሕጂ",
   "new": false,
   "geez": "ናው",
   "src": "book"
  },
  {
   "en": "Morning",
   "rom": "Nguho",
   "ti": "ንጉሆ",
   "new": false,
   "geez": "ሞርኒንግ",
   "src": "book"
  },
  {
   "en": "Afternoon",
   "rom": "Dihri qetri / Dihri fadus",
   "ti": "ድሕሪ ቀትሪ / ድሕሪ ፋዱስ",
   "new": false,
   "geez": "ኣፍተርኑን",
   "src": "chris"
  },
  {
   "en": "Evening",
   "rom": "Mishet",
   "ti": "ምሸት",
   "new": false,
   "geez": "ኢቭኒንግ",
   "src": "book"
  },
  {
   "en": "Night",
   "rom": "Leyti",
   "ti": "ለይቲ",
   "new": false,
   "geez": "ናይት",
   "src": "book"
  },
  {
   "en": "Sun",
   "rom": "Tsehay",
   "ti": "ጸሓይ",
   "new": false,
   "geez": "ሰን",
   "src": "book"
  },
  {
   "en": "Rain",
   "rom": "Zinab",
   "ti": "ዝናብ",
   "new": false,
   "geez": "ረይን",
   "src": "book"
  },
  {
   "en": "Wind",
   "rom": "Nifas",
   "ti": "ንፋስ",
   "new": false,
   "geez": "ዊንድ",
   "src": "book"
  },
  {
   "en": "Cold",
   "rom": "Qezihu",
   "ti": "ቀዚሑ",
   "new": false,
   "geez": "ኮልድ",
   "src": "book"
  },
  {
   "en": "Hot",
   "rom": "Muqet",
   "ti": "ሙቐት",
   "new": false,
   "geez": "ሆት",
   "src": "book"
  }
 ]
};

const ES_DIALOGUES = {
 "meeting": {
  "title": "Meeting someone",
  "emoji": "👋",
  "lines": [
   {
    "who": "A",
    "en": "Hello! How are you?",
    "rom": "Selam! Kemey alekha?",
    "ti": "ሰላም! ከመይ ኣለኻ?"
   },
   {
    "who": "B",
    "en": "I am fine, thank you. And you?",
    "rom": "Tsbuq ale, yeqenyeley. Nsikha-ke?",
    "ti": "ጹቡቕ ኣለኹ፣ የቐንየለይ። ንስኻኸ?"
   },
   {
    "who": "A",
    "en": "I am fine too. What is your name?",
    "rom": "Aneuwn tsbuq. Simkha men iyu?",
    "ti": "ኣነውን ጹቡቕ። ስምካ መን ኢዩ?"
   },
   {
    "who": "B",
    "en": "My name is Dawit. And you?",
    "rom": "Simey Dawit iyu. Nsikha-ke?",
    "ti": "ስመይ ዳዊት ኢዩ። ንስኻኸ?"
   },
   {
    "who": "A",
    "en": "I am Sara. Nice to meet you.",
    "rom": "Ane Sara iye. Bmilaleyna tekhebire.",
    "ti": "ኣነ ሳራ እየ። ብምልላይና ተሓጒሰ።"
   },
   {
    "who": "B",
    "en": "Nice to meet you too.",
    "rom": "Aneuwn bmilaleyna tekhebire.",
    "ti": "ኣነውን ብምልላይና ተሓጒሰ።"
   }
  ]
 },
 "shop": {
  "title": "At the shop",
  "emoji": "🛒",
  "lines": [
   {
    "who": "A",
    "en": "Good morning. Can you help me?",
    "rom": "Kemey hadirki. Kthagzeni tikhil do?",
    "ti": "ከመይ ሓዲርኪ። ክትሕግዘኒ ትኽእል ዶ?"
   },
   {
    "who": "B",
    "en": "Yes, of course. What do you need?",
    "rom": "Iwe, bteKhalay. Entay tedeli?",
    "ti": "እወ፣ ብተኻላይ። እንታይ ትደሊ?"
   },
   {
    "who": "A",
    "en": "I need bread and milk.",
    "rom": "Bani in tseba in idelye.",
    "ti": "ባንን ጸባን እደልየ።"
   },
   {
    "who": "B",
    "en": "Here you are. That is fifty nakfa.",
    "rom": "Ineho. Hamsa nakfa iyu.",
    "ti": "እንሄ። ሓምሳ ናቕፋ ኢዩ።"
   },
   {
    "who": "A",
    "en": "Here is the money. Thank you.",
    "rom": "Genzeb ineho. Yeqenyeley.",
    "ti": "ገንዘብ እንሄ። የቐንየለይ።"
   },
   {
    "who": "B",
    "en": "Thank you. Goodbye.",
    "rom": "Yeqenyeley. Dehan kun.",
    "ti": "የቐንየለይ። ደሓን ኩን።"
   }
  ]
 },
 "directions": {
  "title": "Asking the way",
  "emoji": "🧭",
  "lines": [
   {
    "who": "A",
    "en": "Excuse me, where is the hospital?",
    "rom": "Yiqreta, hospital abey alo?",
    "ti": "ይቕረታ፣ ሆስፒታል ኣበይ ኣሎ?"
   },
   {
    "who": "B",
    "en": "Go straight, then turn right.",
    "rom": "Qetsil bel, dihri-u nab yeman tatew.",
    "ti": "ቀጺል በል፣ ድሕሪኡ ናብ የማን ታጠው።"
   },
   {
    "who": "A",
    "en": "Is it far?",
    "rom": "Rehuq do iyu?",
    "ti": "ርሑቕ ዶ ኢዩ?"
   },
   {
    "who": "B",
    "en": "No, it is near. Ten minutes.",
    "rom": "Aykonen, qerib iyu. Aserte deqiq.",
    "ti": "ኣይኮነን፣ ቀረባ ኢዩ። ዓሰርተ ደቒቕ።"
   },
   {
    "who": "A",
    "en": "Thank you very much.",
    "rom": "Bizuh yeqenyeley.",
    "ti": "ብዙሕ የቐንየለይ።"
   }
  ]
 },
 "doctor": {
  "title": "At the doctor",
  "emoji": "🩺",
  "lines": [
   {
    "who": "A",
    "en": "Good morning, doctor.",
    "rom": "Kemey hadirka, hakim.",
    "ti": "ከመይ ሓዲርካ፣ ሓኪም።"
   },
   {
    "who": "B",
    "en": "Good morning. What is the problem?",
    "rom": "Kemey hadirki. Entay tsegem alekhi?",
    "ti": "ከመይ ሓዲርኪ። እንታይ ጸገም ኣለኺ?"
   },
   {
    "who": "A",
    "en": "My head hurts and I am tired.",
    "rom": "Re'sey yihmeni alo in dekime alekhu in.",
    "ti": "ርእሰይ ይሕመኒ ኣሎን ደኺመ ኣለኹን።"
   },
   {
    "who": "B",
    "en": "Since when?",
    "rom": "Kab mas'i?",
    "ti": "ካብ መዓስ?"
   },
   {
    "who": "A",
    "en": "Since yesterday.",
    "rom": "Kab timali.",
    "ti": "ካብ ትማሊ።"
   },
   {
    "who": "B",
    "en": "Take this medicine and rest.",
    "rom": "Izi medhanit wsed in Arf in.",
    "ti": "እዚ መድሃኒት ውሰድን ዕረፍን።"
   }
  ]
 },
 "phone": {
  "title": "On the phone",
  "emoji": "📞",
  "lines": [
   {
    "who": "A",
    "en": "Hello, is this Dawit?",
    "rom": "Selam, Dawit dikha?",
    "ti": "ሰላም፣ ዳዊት ዲኻ?"
   },
   {
    "who": "B",
    "en": "Yes, speaking. Who is this?",
    "rom": "Iwe, ane iye. Men ikha?",
    "ti": "እወ፣ ኣነ እየ። መን ኢኻ?"
   },
   {
    "who": "A",
    "en": "It is Sara. Are you busy?",
    "rom": "Sara iye. TeSisikha dikha?",
    "ti": "ሳራ እየ። ተጸሚድካ ዲኻ?"
   },
   {
    "who": "B",
    "en": "No. Tell me.",
    "rom": "Aykonen. Negreni.",
    "ti": "ኣይኮነን። ንገረኒ።"
   },
   {
    "who": "A",
    "en": "Can we meet tomorrow?",
    "rom": "Tsibah kninaqeyey nikhil do?",
    "ti": "ጽባሕ ክንራኸብ ንኽእል ዶ?"
   },
   {
    "who": "B",
    "en": "Yes, in the morning. See you.",
    "rom": "Iwe, nigho. Keman kirakheb.",
    "ti": "እወ፣ ንግሆ። ክሳብ ክንራኸብ።"
   }
  ]
 },
 "work": {
  "title": "Talking about work",
  "emoji": "💼",
  "lines": [
   {
    "who": "A",
    "en": "What work do you do?",
    "rom": "Entay sirah tsiErh?",
    "ti": "እንታይ ስራሕ ትሰርሕ?"
   },
   {
    "who": "B",
    "en": "I am a teacher. And you?",
    "rom": "Ane memhir iye. Nsikha-ke?",
    "ti": "ኣነ መምህር እየ። ንስኻኸ?"
   },
   {
    "who": "A",
    "en": "I work in a hospital. I am a nurse.",
    "rom": "Ane ab hospital isirh. Nersi iye.",
    "ti": "ኣነ ኣብ ሆስፒታል እሰርሕ። ነርሲ እየ።"
   },
   {
    "who": "B",
    "en": "That is good work.",
    "rom": "Tsbuq sirah iyu.",
    "ti": "ጹቡቕ ስራሕ ኢዩ።"
   },
   {
    "who": "A",
    "en": "Thank you. I like it.",
    "rom": "Yeqenyeley. Yifetweni iyu.",
    "ti": "የቐንየለይ። ይፈትወኒ ኢዩ።"
   }
  ]
 }
};

const ES_UNITS = [
 {
  "level": 1,
  "id": "u1",
  "title": "Hello and goodbye",
  "emoji": "👋",
  "source": "src:greetings",
  "goal": "Say hello, thank you and goodbye.",
  "dialogue": "meeting"
 },
 {
  "level": 1,
  "id": "u2",
  "title": "Everyday sentences",
  "emoji": "💬",
  "source": "src:phrases",
  "goal": "The sentences you need first.",
  "dialogue": null
 },
 {
  "level": 1,
  "id": "u3",
  "title": "Numbers",
  "emoji": "🔢",
  "source": "src:numbers",
  "goal": "Count, and say how much.",
  "dialogue": null
 },
 {
  "level": 1,
  "id": "u4",
  "title": "Days and months",
  "emoji": "📅",
  "source": "src:days+months",
  "goal": "Talk about when.",
  "dialogue": null
 },
 {
  "level": 2,
  "id": "u5",
  "title": "Family and people",
  "emoji": "👨‍👩‍👧",
  "source": "src:family",
  "goal": "Name the people around you.",
  "dialogue": null
 },
 {
  "level": 2,
  "id": "u6",
  "title": "The body",
  "emoji": "🫀",
  "source": "src:body",
  "goal": "Name parts of the body.",
  "dialogue": "doctor"
 },
 {
  "level": 2,
  "id": "u7",
  "title": "Feelings",
  "emoji": "😊",
  "source": "src:emotions",
  "goal": "Say how you feel.",
  "dialogue": null
 },
 {
  "level": 2,
  "id": "u8",
  "title": "Jobs",
  "emoji": "👷",
  "source": "src:jobs",
  "goal": "Talk about work.",
  "dialogue": "work"
 },
 {
  "level": 3,
  "id": "u9",
  "title": "The house",
  "emoji": "🏠",
  "source": "new:house",
  "goal": "Rooms and parts of a home.",
  "dialogue": null
 },
 {
  "level": 3,
  "id": "u10",
  "title": "Furniture and things at home",
  "emoji": "🛏",
  "source": "new:furniture",
  "goal": "What is in each room.",
  "dialogue": null
 },
 {
  "level": 3,
  "id": "u11",
  "title": "In the kitchen",
  "emoji": "🍳",
  "source": "new:kitchen",
  "goal": "Cooking, eating and drinking.",
  "dialogue": null
 },
 {
  "level": 3,
  "id": "u12",
  "title": "Clothes",
  "emoji": "👕",
  "source": "new:clothes",
  "goal": "What you wear.",
  "dialogue": null
 },
 {
  "level": 4,
  "id": "u13",
  "title": "Food and drink",
  "emoji": "🍽",
  "source": "src:food",
  "goal": "Order and ask for food.",
  "dialogue": "shop"
 },
 {
  "level": 4,
  "id": "u14",
  "title": "Animals",
  "emoji": "🐘",
  "source": "src:animals",
  "goal": "Living things around you.",
  "dialogue": null
 },
 {
  "level": 4,
  "id": "u15",
  "title": "Colours",
  "emoji": "🎨",
  "source": "src:colors",
  "goal": "Describe what you see.",
  "dialogue": null
 },
 {
  "level": 4,
  "id": "u16",
  "title": "Places and travel",
  "emoji": "📍",
  "source": "src:places+transport",
  "goal": "Get around town.",
  "dialogue": "directions"
 },
 {
  "level": 5,
  "id": "u17",
  "title": "Things you use every day",
  "emoji": "🎒",
  "source": "new:things",
  "goal": "Objects you carry and use.",
  "dialogue": null
 },
 {
  "level": 5,
  "id": "u18",
  "title": "Doing things",
  "emoji": "🏃",
  "source": "new:doing",
  "goal": "Actions, in the 'to ...' form.",
  "dialogue": null
 },
 {
  "level": 5,
  "id": "u19",
  "title": "More actions",
  "emoji": "🤸",
  "source": "src:verbs",
  "goal": "Actions already in the app.",
  "dialogue": null
 },
 {
  "level": 5,
  "id": "u20",
  "title": "Time and weather",
  "emoji": "🌤",
  "source": "new:time",
  "goal": "Today, tomorrow, and the weather.",
  "dialogue": null
 },
 {
  "level": 6,
  "id": "u21",
  "title": "Meeting someone",
  "emoji": "🤝",
  "source": "dlg",
  "goal": "Practise a real conversation.",
  "dialogue": "meeting"
 },
 {
  "level": 6,
  "id": "u22",
  "title": "At the shop",
  "emoji": "🛒",
  "source": "dlg",
  "goal": "Practise a real conversation.",
  "dialogue": "shop"
 },
 {
  "level": 6,
  "id": "u23",
  "title": "Asking the way",
  "emoji": "🧭",
  "source": "dlg",
  "goal": "Practise a real conversation.",
  "dialogue": "directions"
 },
 {
  "level": 6,
  "id": "u24",
  "title": "On the phone",
  "emoji": "📞",
  "source": "dlg",
  "goal": "Practise a real conversation.",
  "dialogue": "phone"
 }
];

/* ─── progress (local; mirrors how the rest of the app stores state) ─── */
const ES_KEY = 'fidel-english-progress';
function esLoad() { try { return JSON.parse(localStorage.getItem(ES_KEY) || '{}'); } catch { return {}; } }
function esSave(p) { try { localStorage.setItem(ES_KEY, JSON.stringify(p)); } catch {} }
let esProgress = esLoad();
let esOpenUnit = null;

/* Resolve a unit's words. "src:a+b" pulls live from VOCAB so the app's
   vetted vocabulary stays the single source of truth. */
function esWords(unit) {
  const s = unit.source || '';
  if (s.startsWith('new:')) return ES_NEW_WORDS[s.slice(4)] || [];
  if (s.startsWith('src:')) {
    const V = (typeof VOCAB !== 'undefined') ? VOCAB : {};
    return s.slice(4).split('+').flatMap(k => (V[k] || []).map(x => ({
      en: x.eng, rom: x.rom, ti: x.tig, new: false
    })));
  }
  return [];
}

/* Speak English with an English voice; Tigrinya falls back to the app's speak(). */
function esSpeakEn(text) {
  if (!('speechSynthesis' in window)) return;
  try {
    const u = new SpeechSynthesisUtterance(text.replace(/\s*\/\s*/g, ', '));
    const v = (speechSynthesis.getVoices() || []).find(x => x.lang && x.lang.startsWith('en'));
    if (v) u.voice = v;
    u.lang = v ? v.lang : 'en-US';
    u.rate = 0.8;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch {}
}
function esSpeakTi(text) { if (typeof speak === 'function') speak(text); }

function esEsc(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
                  .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

/* ─── rendering ─── */
function esRender() {
  const host = document.getElementById('esBody');
  if (!host) return;

  const done = ES_UNITS.filter(u => esProgress[u.id]).length;
  const pct  = Math.round(done / ES_UNITS.length * 100);
  document.getElementById('esProgFill').style.width = pct + '%';
  document.getElementById('esProgText').textContent =
    done + ' of ' + ES_UNITS.length + ' lessons done';

  let html = '';
  for (const lvl of Object.keys(ES_LEVELS)) {
    const units = ES_UNITS.filter(u => String(u.level) === String(lvl));
    if (!units.length) continue;
    html += '<div class="es-level"><span class="es-level-n">Step ' + lvl + '</span>'
          + esEsc(ES_LEVELS[lvl]) + '</div>';
    for (const u of units) html += esUnitCard(u);
  }
  host.innerHTML = html;
}

function esUnitCard(u) {
  const open  = esOpenUnit === u.id;
  const done  = !!esProgress[u.id];
  const words = esWords(u);
  const dlg   = u.dialogue ? ES_DIALOGUES[u.dialogue] : null;
  const count = u.source === 'dlg'
    ? (dlg ? dlg.lines.length + ' lines' : '')
    : words.length + ' words';

  let h = '<div class="es-unit' + (open ? ' open' : '') + '">'
    + '<button class="es-unit-head" data-es-unit="' + u.id + '">'
    +   '<span class="es-emoji">' + u.emoji + '</span>'
    +   '<span class="es-meta"><span class="es-title">' + esEsc(u.title) + '</span>'
    +     '<span class="es-goal">' + esEsc(u.goal) + '</span></span>'
    +   '<span class="es-right">' + (done ? '<span class="es-done">✓</span>' : '')
    +     '<span class="es-count">' + count + '</span></span>'
    + '</button>';

  if (open) {
    h += '<div class="es-unit-body">';
    if (u.source !== 'dlg') {
      h += '<div class="es-words">' + words.map(esWordCard).join('') + '</div>';
      /* Two different states: `new` = nobody has checked the word at all;
         `check` = Chris gave the word but I wrote the Fidel spelling from his
         romanization, so the spelling (not the word) still needs his eye. */
      const unchecked = words.filter(x => x.new).length;
      const spelling  = words.filter(x => x.check).length;
      if (unchecked) {
        h += '<p class="es-review">⚠ ' + unchecked + ' word'
           + (unchecked === 1 ? ' is' : 's are') + ' still waiting on a native '
           + 'speaker. The rest are from the verified word list.</p>';
      }
      if (spelling) {
        h += '<p class="es-spell">✎ ' + spelling + ' word'
           + (spelling === 1 ? "'s" : "s'") + ' Fidel spelling was written from '
           + 'a romanization and should be double-checked.</p>';
      }
    }
    if (dlg) {
      h += '<div class="es-dlg-title">' + dlg.emoji + ' ' + esEsc(dlg.title) + '</div>'
         + '<div class="es-dlg">' + dlg.lines.map(esDlgLine).join('') + '</div>'
         + '<p class="es-review">⚠ This conversation was drafted for this feature '
         + 'and still needs a native speaker to check it.</p>';
    }
    h += esGameHtml(u);
    h += '<button class="es-complete" data-es-done="' + u.id + '">'
       + (done ? 'Mark as not done' : '✓ I have learned this') + '</button></div>';
  }
  return h + '</div>';
}

/* The three-line card: English / Tigrinya in English letters / Tigrinya */
function esWordCard(x) {
  return '<div class="es-word" data-es-en="' + esEsc(x.en) + '" data-es-ti="' + esEsc(x.ti) + '">'
       +   '<div class="es-en">' + esEsc(x.en) + '</div>'
       /* How the English word sounds, written in Fidel — from the book's
          verified data, so a reader who knows Ge'ez can pronounce it. */
       + (x.geez ? '<div class="es-geez">' + esEsc(x.geez) + '</div>' : '')
       +   '<div class="es-rom">' + esEsc(x.rom || '') + '</div>'
       +   '<div class="es-ti">' + esEsc(x.ti) + '</div>'
       +   '<div class="es-spk"><span class="es-spk-en">🔊 English</span>'
       +     '<span class="es-spk-ti">ፊደል</span></div>'
       + '</div>';
}

function esDlgLine(l) {
  return '<div class="es-line es-' + (l.who === 'A' ? 'a' : 'b') + '"'
       + ' data-es-en="' + esEsc(l.en) + '" data-es-ti="' + esEsc(l.ti) + '">'
       +   '<div class="es-en">' + esEsc(l.en) + '</div>'
       +   '<div class="es-rom">' + esEsc(l.rom) + '</div>'
       +   '<div class="es-ti">' + esEsc(l.ti) + '</div>'
       + '</div>';
}

/* ═══════════════════════════════════════════════════════════════
   PRACTICE — multiple choice, matching pairs, and listening.
   Every question is built from the words of the lesson you are in, so
   nothing unverified sneaks in and nothing is tested before it is taught.
   ═══════════════════════════════════════════════════════════════ */

/* Short buzz on a correct/incorrect tap. navigator.vibrate is absent on iOS
   Safari and inside some embedded browsers, so this is best-effort only. */
function esBuzz(ms) {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch {}
}

const ES_SCORE_KEY = 'fidel-english-scores';
function esScores()      { try { return JSON.parse(localStorage.getItem(ES_SCORE_KEY) || '{}'); } catch { return {}; } }
function esSaveScore(id, pct) {
  const s = esScores();
  if (!s[id] || pct > s[id]) {
    s[id] = pct;
    try { localStorage.setItem(ES_SCORE_KEY, JSON.stringify(s)); } catch {}
    esSyncPush();
  }
}

let esGame = null;   // { unitId, mode, qs, i, right, picked, pairs, sel, done }

function esShuffle(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* Distractors come from the same lesson first — telling ማይ from ሓዊ is the
   lesson; telling it from a word three units away is not. */
function esOptions(correct, pool, key) {
  const others = esShuffle(pool.filter(w => w[key] !== correct[key])).slice(0, 3);
  return esShuffle([correct, ...others]);
}

function esBuildQuiz(words, mode) {
  const usable = words.filter(w => w.en && w.ti);
  return esShuffle(usable).slice(0, Math.min(10, usable.length)).map(w => ({
    word: w,
    mode,
    options: esOptions(w, usable, mode === 'enToTi' ? 'ti' : 'en'),
  }));
}

function esStartGame(unitId, mode) {
  const unit = ES_UNITS.find(u => u.id === unitId);
  const words = esWords(unit).filter(w => w.en && w.ti);
  if (words.length < 4) return;                     /* too few for 4 options */
  esGame = { unitId, mode, right: 0, i: 0, picked: null, done: false };
  if (mode === 'match') {
    const picked = esShuffle(words).slice(0, Math.min(5, words.length));
    esGame.pairs = picked;
    esGame.left  = esShuffle(picked.map(w => ({ k: w.ti, label: w.en, side: 'en' })));
    esGame.right = esShuffle(picked.map(w => ({ k: w.ti, label: w.ti, side: 'ti' })));
    esGame.sel = null; esGame.matched = new Set(); esGame.wrong = null;
  } else {
    esGame.qs = esBuildQuiz(words, mode);
  }
  esRender();
}

function esAnswer(choiceTi) {
  if (!esGame || esGame.picked !== null) return;
  const q = esGame.qs[esGame.i];
  const correct = choiceTi === q.word.ti;
  esGame.picked = choiceTi;
  if (correct) { esGame.right++; esBuzz(18); } else esBuzz([12, 60, 12]);
  if (q.mode === 'tiToEn' || q.mode === 'listen') esSpeakEn(q.word.en);
  esRender();
  setTimeout(() => {
    if (!esGame) return;
    esGame.picked = null;
    esGame.i++;
    if (esGame.i >= esGame.qs.length) {
      esGame.done = true;
      esSaveScore(esGame.unitId + ':' + esGame.mode, Math.round(esGame.right / esGame.qs.length * 100));
    }
    esRender();
  }, correct ? 650 : 1400);
}

function esMatchTap(side, k) {
  if (!esGame || esGame.matched.has(k)) return;
  if (!esGame.sel) { esGame.sel = { side, k }; esRender(); return; }
  if (esGame.sel.side === side) { esGame.sel = { side, k }; esRender(); return; }
  if (esGame.sel.k === k) {
    esGame.matched.add(k); esGame.sel = null; esBuzz(18);
    if (esGame.matched.size === esGame.pairs.length) {
      esGame.done = true;
      esSaveScore(esGame.unitId + ':match', 100);
    }
  } else {
    esGame.wrong = k; esGame.sel = null;
    setTimeout(() => { if (esGame) { esGame.wrong = null; esRender(); } }, 600);
  }
  esRender();
}

// ─── rendering ───────────────────────────────────────────────────────────────

function esGameHtml(unit) {
  const words = esWords(unit).filter(w => w.en && w.ti);
  if (words.length < 4) return '';
  const sc = esScores();
  const best = m => sc[unit.id + ':' + m] != null ? `<span class="es-best">${sc[unit.id + ':' + m]}%</span>` : '';

  if (!esGame || esGame.unitId !== unit.id) {
    return '<div class="es-practice"><div class="es-practice-h">Practice</div>'
      + '<div class="es-modes">'
      + `<button class="es-mode" data-es-game="${unit.id}|enToTi">🇬🇧→ፊደል English to Tigrinya ${best('enToTi')}</button>`
      + `<button class="es-mode" data-es-game="${unit.id}|tiToEn">ፊደል→🇬🇧 Tigrinya to English ${best('tiToEn')}</button>`
      + `<button class="es-mode" data-es-game="${unit.id}|listen">🔊 Listen and choose ${best('listen')}</button>`
      + `<button class="es-mode" data-es-game="${unit.id}|match">🔗 Match the pairs ${best('match')}</button>`
      + '</div></div>';
  }
  return '<div class="es-practice">' + (esGame.mode === 'match' ? esMatchHtml() : esQuizHtml()) + '</div>';
}

function esQuizHtml() {
  const g = esGame;
  if (g.done) {
    const pct = Math.round(g.right / g.qs.length * 100);
    return '<div class="es-done">'
      + `<div class="es-done-emoji">${pct === 100 ? '🌟' : pct >= 60 ? '👏' : '💪'}</div>`
      + `<div class="es-done-score">${g.right} / ${g.qs.length}</div>`
      + `<button class="es-mode" data-es-game="${g.unitId}|${g.mode}">Try again</button>`
      + '<button class="es-mode" data-es-game="x|x">Back to practice</button></div>';
  }
  const q = g.qs[g.i];
  const askTi = q.mode === 'enToTi';
  const prompt = q.mode === 'listen'
    ? `<button class="es-listen-big" data-es-say="${esEsc(q.word.en)}">🔊 Tap to hear</button>`
    : `<div class="${askTi ? 'es-q-en' : 'es-q-ti'}">${esEsc(askTi ? q.word.en : q.word.ti)}</div>`;

  const opts = q.options.map(o => {
    const label = askTi || q.mode === 'listen' ? o.ti : o.en;
    let cls = 'es-opt';
    if (g.picked !== null) {
      if (o.ti === q.word.ti) cls += ' es-opt-right';
      else if (o.ti === g.picked) cls += ' es-opt-wrong';
    }
    return `<button class="${cls}" data-es-ans="${esEsc(o.ti)}">${esEsc(label)}</button>`;
  }).join('');

  return `<div class="es-quiz-bar"><span>${g.i + 1} / ${g.qs.length}</span>`
       + `<span class="es-quiz-score">✓ ${g.right}</span>`
       + `<button class="es-quit" data-es-game="x|x">✕</button></div>`
       + `<div class="es-q">${prompt}</div><div class="es-opts">${opts}</div>`;
}

function esMatchHtml() {
  const g = esGame;
  if (g.done) {
    return '<div class="es-done"><div class="es-done-emoji">🌟</div>'
         + '<div class="es-done-score">All matched</div>'
         + `<button class="es-mode" data-es-game="${g.unitId}|match">Again</button>`
         + '<button class="es-mode" data-es-game="x|x">Back to practice</button></div>';
  }
  const col = (items, side) => items.map(it => {
    let cls = 'es-card';
    if (g.matched.has(it.k)) cls += ' es-card-done';
    else if (g.sel && g.sel.side === side && g.sel.k === it.k) cls += ' es-card-sel';
    else if (g.wrong === it.k) cls += ' es-card-bad';
    return `<button class="${cls}" data-es-match="${side}|${esEsc(it.k)}">${esEsc(it.label)}</button>`;
  }).join('');
  return `<div class="es-quiz-bar"><span>Match ${g.matched.size} / ${g.pairs.length}</span>`
       + `<button class="es-quit" data-es-game="x|x">✕</button></div>`
       + `<div class="es-match"><div class="es-col">${col(g.left,'en')}</div>`
       + `<div class="es-col">${col(g.right,'ti')}</div></div>`;
}

/* ═══════════════════════════════════════════════════════════════
   CLOUD SYNC for the English School.

   Children's progress syncs through progress/{studentId}, keyed by their
   Student ID. Adults have no Student ID, so this uses user_data/{uid} — the
   same document the dictionary favourites use, and one the security rules
   already restrict to its owner.

   Merging, never overwriting: a lesson counts as done if either side says so,
   and a score is the better of the two. Otherwise opening the app on a second
   device would wipe whichever copy wrote last.
   ═══════════════════════════════════════════════════════════════ */

let esSyncedUid = null;
let esPushTimer = null;

function esCanSync() {
  return typeof syncUser !== 'undefined' && syncUser
      && typeof _syncDb !== 'undefined' && _syncDb;
}

function esMergeInto(localObj, remoteObj, pick) {
  let changed = false;
  for (const k of Object.keys(remoteObj || {})) {
    const merged = pick(localObj[k], remoteObj[k]);
    if (merged !== localObj[k]) { localObj[k] = merged; changed = true; }
  }
  return changed;
}

async function esSyncPull() {
  if (!esCanSync() || esSyncedUid === syncUser.uid) return;
  esSyncedUid = syncUser.uid;
  try {
    const doc = await _syncDb.collection('user_data').doc(syncUser.uid).get();
    const remote = doc.exists ? (doc.data() || {}).englishSchool : null;
    if (!remote) { esSyncPush(); return; }      /* first device: seed the cloud */

    /* a lesson is done if either side says so; keep the earlier timestamp */
    const a = esMergeInto(esProgress, remote.lessons || {},
                          (l, r) => (l && r) ? Math.min(l, r) : (l || r));
    /* a score is the best either side has reached */
    const scores = esScores();
    const b = esMergeInto(scores, remote.scores || {},
                          (l, r) => Math.max(l || 0, r || 0));

    if (a) esSave(esProgress);
    if (b) { try { localStorage.setItem(ES_SCORE_KEY, JSON.stringify(scores)); } catch {} }
    if (a || b) { esRender(); esSyncPush(); }   /* push the merged result back */
  } catch { /* offline or denied: local progress still works */ }
}

function esSyncPush() {
  if (!esCanSync()) return;
  clearTimeout(esPushTimer);
  /* Debounced: answering ten quiz questions should cost one write, not ten.
     Spark has a daily write quota and this is a background nicety. */
  esPushTimer = setTimeout(() => {
    try {
      _syncDb.collection('user_data').doc(syncUser.uid).set({
        englishSchool: {
          lessons: esProgress,
          scores: esScores(),
          updatedAt: Date.now(),
        }
      }, { merge: true }).catch(() => {});
    } catch {}
  }, 2500);
}

/* ─── styles ─── */
const ES_CSS = `
/* Uses the app's own theme variables so this follows light/dark automatically. */
#view-english { padding: 0 14px 90px; }
.es-head { text-align:center; padding:14px 0 10px; }
.es-head h2 { margin:0; font-size:1.3rem; color:var(--green); font-weight:800; }
.es-head p  { margin:3px 0 0; font-size:.78rem; color:var(--text-dim); }
.es-prog { height:6px; background:var(--bg); border-radius:3px; overflow:hidden; margin:10px 0 4px; }
.es-prog-fill { height:100%; background:var(--green); width:0; transition:width .4s; }
.es-prog-text { font-size:.72rem; color:var(--text-dim); text-align:center; margin-bottom:14px; }
.es-level { font-size:.72rem; font-weight:800; letter-spacing:.8px; text-transform:uppercase;
  color:var(--text-dim); margin:18px 0 8px; display:flex; align-items:center; gap:8px; }
.es-level-n { background:var(--bg); color:var(--green); padding:2px 8px; border-radius:20px; letter-spacing:0; }
.es-unit { background:var(--card); border:1px solid var(--border);
  border-radius:16px; margin-bottom:8px; overflow:hidden; }
.es-unit.open { border-color:var(--green); }
.es-unit-head { width:100%; display:flex; align-items:center; gap:12px; padding:13px 14px;
  background:none; border:0; cursor:pointer; text-align:left; color:inherit; }
.es-emoji { font-size:1.5rem; flex-shrink:0; }
.es-meta { flex:1; min-width:0; }
.es-title { display:block; font-size:.95rem; font-weight:700; color:var(--text); }
.es-goal  { display:block; font-size:.74rem; color:var(--text-dim); margin-top:2px; }
.es-right { display:flex; align-items:center; gap:7px; flex-shrink:0; }
.es-count { font-size:.68rem; color:var(--text-dim); white-space:nowrap; }
.es-done  { color:var(--green); font-weight:800; }
.es-unit-body { padding:0 14px 14px; }
.es-words { display:grid; grid-template-columns:repeat(auto-fill,minmax(150px,1fr)); gap:8px; }
.es-word { background:var(--bg); border:1px solid var(--border);
  border-radius:13px; padding:11px 12px; cursor:pointer; }
.es-word:active { border-color:var(--green); }
.es-en  { font-size:1rem; font-weight:800; color:var(--text); }
.es-geez { font-size:.9rem; color:var(--text); opacity:.55; margin-top:1px;
  font-family:'Noto Sans Ethiopic',sans-serif; }
.es-rom { font-size:.8rem; color:var(--green); font-weight:600; margin-top:2px; }
.es-ti  { font-size:1.05rem; color:var(--text); opacity:.75; margin-top:2px;
  font-family:'Noto Sans Ethiopic',sans-serif; }
.es-spk { display:flex; justify-content:space-between; margin-top:7px; font-size:.64rem;
  color:var(--text-dim); }
.es-spk-ti { font-family:'Noto Sans Ethiopic',sans-serif; }
.es-dlg-title { font-size:.85rem; font-weight:700; color:var(--green); margin:16px 0 8px; }
.es-dlg { display:flex; flex-direction:column; gap:7px; }
.es-line { padding:10px 12px; border-radius:13px; max-width:88%; cursor:pointer;
  border:1px solid var(--border); }
.es-a { background:var(--bg);   align-self:flex-start; border-top-left-radius:4px; }
.es-b { background:var(--card); align-self:flex-end;   border-top-right-radius:4px; }
.es-line .es-en { font-size:.92rem; }
.es-spell { font-size:.7rem; color:var(--green); background:var(--bg);
  border:1px solid var(--border); border-radius:10px; padding:8px 10px; margin:8px 0 0; }
.es-review { font-size:.7rem; color:#B45309; background:rgba(251,191,36,.14);
  border:1px solid rgba(251,191,36,.4); border-radius:10px; padding:8px 10px; margin:12px 0 0; }
.es-complete { width:100%; margin-top:14px; padding:12px; border-radius:13px; cursor:pointer;
  background:var(--bg); border:1px solid var(--green);
  color:var(--green); font-weight:700; font-size:.9rem; }

/* Practice */
.es-practice { margin-top:14px; border-top:1px solid var(--border); padding-top:12px; }
.es-practice-h { font-size:.72rem; font-weight:800; letter-spacing:.8px; text-transform:uppercase;
  color:var(--text-dim); margin-bottom:8px; }
.es-modes { display:grid; gap:7px; }
.es-mode { width:100%; padding:11px 13px; border-radius:12px; cursor:pointer; text-align:left;
  background:var(--bg); border:1px solid var(--border); color:var(--text);
  font-size:.86rem; font-weight:600; display:flex; align-items:center; gap:8px; }
.es-mode:active { border-color:var(--green); }
.es-best { margin-left:auto; font-size:.72rem; font-weight:800; color:var(--green); }
.es-quiz-bar { display:flex; align-items:center; gap:10px; font-size:.76rem;
  color:var(--text-dim); margin-bottom:12px; }
.es-quiz-score { color:var(--green); font-weight:700; }
.es-quit { margin-left:auto; background:none; border:0; color:var(--text-dim);
  font-size:1rem; cursor:pointer; padding:2px 6px; }
.es-q { background:var(--bg); border:1px solid var(--border); border-radius:16px;
  padding:22px 14px; text-align:center; margin-bottom:12px; }
.es-q-en { font-size:1.5rem; font-weight:800; color:var(--text); }
.es-q-ti { font-size:1.9rem; color:var(--text); font-family:'Noto Sans Ethiopic',sans-serif; }
.es-listen-big { background:none; border:0; cursor:pointer; font-size:1.1rem;
  font-weight:700; color:var(--green); padding:10px 16px; }
.es-opts { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
.es-opt { padding:14px 10px; border-radius:13px; cursor:pointer; min-height:56px;
  background:var(--card); border:1.5px solid var(--border); color:var(--text);
  font-size:1.05rem; font-family:'Noto Sans Ethiopic',sans-serif; }
.es-opt-right { border-color:var(--green); background:rgba(74,222,128,.16); }
.es-opt-wrong { border-color:#ef4444; background:rgba(239,68,68,.14); }
.es-match { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
.es-col { display:grid; gap:7px; }
.es-card { padding:13px 8px; border-radius:12px; cursor:pointer; min-height:50px;
  background:var(--card); border:1.5px solid var(--border); color:var(--text);
  font-size:.95rem; font-family:'Noto Sans Ethiopic',sans-serif; }
.es-card-sel  { border-color:var(--green); background:rgba(74,222,128,.14); }
.es-card-done { opacity:.35; pointer-events:none; border-style:dashed; }
.es-card-bad  { border-color:#ef4444; background:rgba(239,68,68,.14); }
.es-done { text-align:center; padding:12px 0; display:grid; gap:9px; }
.es-done-emoji { font-size:2.6rem; }
.es-done-score { font-size:1.3rem; font-weight:800; color:var(--text); }
`;

/* ─── mount: builds its own view + nav button, so index.html needs one script tag ─── */
function esMount() {
  if (document.getElementById('view-english')) return;

  const st = document.createElement('style');
  st.textContent = ES_CSS;
  document.head.appendChild(st);

  const anchor = document.getElementById('view-learn');
  if (!anchor || !anchor.parentNode) return;
  const view = document.createElement('section');
  view.id = 'view-english';
  view.className = anchor.className.replace(/\bactive\b/, '').trim();
  view.innerHTML =
      '<div class="es-head"><h2>English School</h2>'
    + '<p>Step by step, for Tigrinya speakers · ንተዛረብቲ ትግርኛ</p></div>'
    + '<div class="es-prog"><div class="es-prog-fill" id="esProgFill"></div></div>'
    + '<div class="es-prog-text" id="esProgText"></div>'
    + '<div id="esBody"></div>';
  anchor.parentNode.insertBefore(view, anchor.nextSibling);

  const nav = document.querySelector('.hnav-btn[data-view="learn"]');
  if (nav && nav.parentNode) {
    const btn = nav.cloneNode(true);
    btn.classList.remove('active');
    btn.setAttribute('data-view', 'english');
    btn.id = 'esNavBtn';
    const ic = btn.querySelector('.hnav-icon'); if (ic) ic.textContent = '🗣';
    /* The label is a bare text node after the icon div, not an element. */
    [...btn.childNodes].forEach(n => { if (n.nodeType === 3 && n.textContent.trim()) n.textContent = 'English'; });
    btn.addEventListener('click', () => {
      if (typeof showView === 'function') showView('english');
      esRender();
      esWarmVocab();            /* no-ops after the first open */
    });
    nav.parentNode.insertBefore(btn, nav.nextSibling);
  }

  /* One delegated listener for the whole view. */
  view.addEventListener('click', e => {
    const head = e.target.closest('[data-es-unit]');
    if (head) {
      const id = head.dataset.esUnit;
      esOpenUnit = (esOpenUnit === id) ? null : id;
      esGame = null;                      /* don't leave a game running in a closed unit */
      esRender();
      return;
    }
    const mark = e.target.closest('[data-es-done]');
    if (mark) {
      const id = mark.dataset.esDone;
      if (esProgress[id]) delete esProgress[id]; else esProgress[id] = Date.now();
      esSave(esProgress); esSyncPush(); esRender(); return;
    }
    const game = e.target.closest('[data-es-game]');
    if (game) {
      const [id, mode] = game.dataset.esGame.split('|');
      if (id === 'x') { esGame = null; esRender(); } else esStartGame(id, mode);
      return;
    }
    const ans = e.target.closest('[data-es-ans]');
    if (ans) { esAnswer(ans.dataset.esAns); return; }
    const mt = e.target.closest('[data-es-match]');
    if (mt) { const [side, k] = mt.dataset.esMatch.split('|'); esMatchTap(side, k); return; }
    const say = e.target.closest('[data-es-say]');
    if (say) { esSpeakEn(say.dataset.esSay); return; }
    const ti = e.target.closest('.es-spk-ti');
    if (ti) { const c = ti.closest('[data-es-ti]'); if (c) esSpeakTi(c.dataset.esTi); return; }
    const card = e.target.closest('[data-es-en]');
    if (card) esSpeakEn(card.dataset.esEn);
  });

  esApplyVisibility();
  esRender();
  esTrackVocabLoads();
}

/* The app's loadVocab(cat) replaces VOCAB[cat] with the real JSON when a user
   opens that Vocabulary tab. Record which categories that covers so the
   English School does not fetch the same file a second time. */
function esTrackVocabLoads() {
  if (typeof loadVocab !== 'function' || window._esWrapped) return;
  window._esWrapped = true;
  const original = loadVocab;
  window.loadVocab = function (cat) {
    esFresh.add(cat);
    return original.apply(this, arguments);
  };
}

/* The app treats api/data/<cat>.json as the real vocabulary and only copies it
   into VOCAB when the user opens that Vocabulary tab (loadVocab). A learner who
   goes straight to the English School would otherwise see the inline fallback,
   which can drift from the JSON. Load the categories we use up front. */
let esWarmed = false;
async function esWarmVocab() {
  if (esWarmed) return;
  esWarmed = true;
  const cats = [...new Set(ES_UNITS
    .filter(u => (u.source || '').startsWith('src:'))
    .flatMap(u => u.source.slice(4).split('+')))]
    /* Skip anything already pulled in - either by the app's own loadVocab, or
       before our wrapper was installed (the default Vocabulary tab fetches at
       init). The performance timeline is the reliable record of both. */
    .filter(c => !esFresh.has(c) && !esAlreadyFetched(c));
  if (!cats.length) return;
  let changed = false;
  await Promise.all(cats.map(async c => {
    try {
      const r = await fetch('./api/data/' + c + '.json');
      if (!r.ok) return;
      const data = await r.json();
      if (Array.isArray(data) && data.length && typeof VOCAB !== 'undefined') {
        VOCAB[c] = data; esFresh.add(c); changed = true;
      }
    } catch {}                     /* offline: the inline fallback is fine */
  }));
  if (changed) esRender();
}

/* Categories known to hold the real JSON rather than the inline fallback. */
const esFresh = new Set();

/* True if this category's JSON has already been requested this page load. */
function esAlreadyFetched(cat) {
  try {
    return performance.getEntriesByType('resource')
      .some(r => r.name.includes('/api/data/' + cat + '.json'));
  } catch { return false; }
}

/* Adult (parent) accounts only — mirrors how the parental-controls button is gated. */
function esApplyVisibility() {
  esSyncPull();                       /* no-ops until a user is signed in */
  const btn = document.getElementById('esNavBtn');
  if (!btn) return;
  const prof = (typeof syncProfile !== 'undefined') ? syncProfile : null;
  const isAdult = !!prof && ['parent', 'admin', 'super_admin'].includes(prof.role);
  btn.style.display = isAdult ? '' : 'none';
  if (!isAdult && document.getElementById('view-english')?.classList.contains('active')) {
    if (typeof showView === 'function') showView('learn');
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', esMount);
else esMount();
setInterval(esApplyVisibility, 2000);   /* role arrives asynchronously after sign-in */
