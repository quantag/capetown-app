// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

/**
 * Words of the public tools pages, the list and the page of each tool (addresses: lib/addresses.ts), and of the page
 * above them, /apps/, open to everyone with no account. Used by the pages (ui/GamesSite.tsx) and by the build
 * (vite.config.ts), as lib/gamesSite.ts is. Plain data only: this file is loaded by Node too.
 *
 * A tool shows up on these pages only when it has an entry here. A new one: an entry with the id it has in ui/toolList.tsx, and a picture public/shots/<id>.png.
 */
import { INFO_URL, ON_INFO } from './site';
import { TOOLS_AT, appAt, folderAt } from './addresses';

export interface SiteTool {
  id: string;
  name: string;
  /** What it is, a few words, for the title of its page. */
  kind: string;
  /** One or two sentences: the card in the list, and the page's description. */
  lead: string;
  /** How it is used. */
  how: string;
  /**
   * It is made for an account: `points` are what it can do there, one sentence each, with pictures (`shots`, files in
   * public/). On its public page the tool opens all the same, to be tried, and asks for the sign-in where it needs the
   * account or our server (lib/guest.ts). Only a tool whose entry in ui/toolList.tsx has no window gets a page of words instead.
   */
  account?: { points: string[]; shots: { src: string; alt: string }[] };
  /** On its public page, in the bar under the tool: what a visitor's try is, when it is not a draft in the browser. One sentence. */
  tries?: string;
  /** It asks our server for something: `how` says what, in place of TOOLS_PRIVATE. */
  asks?: true;
  /** A site of its own: the card is a link to it, and it has no page here. */
  href?: string;
}

export const APPS_PATH = '/apps/';
export const TOOLS_PATH = ON_INFO ? TOOLS_AT : '/tools/';
export const toolPath = (id: string) => (ON_INFO ? appAt('tool', id) : `/tools/${id}/`);
export const toolFolderPath = (group: string) => (ON_INFO ? folderAt('tool', group) : `/tools/#${group}`);
export const appsUrl = () => `${INFO_URL}/apps/`;
export const toolUrl = (id?: string) => `${INFO_URL}${id ? appAt('tool', id) : TOOLS_AT}`;
export const toolShot = (id: string) => `/shots/${id}.png`;

export const SITE_TOOLS: SiteTool[] = [
  { id: 'calendar', name: 'Calendar', kind: 'your scheduled calls and events in one place', lead: 'A calendar that knows your calls. Schedule one with a person or a group, and it stands in the calendar of everyone in the chat, with a Join button when it is time.', how: 'Press New and choose a call or an event. A call goes to a chat, and everyone there sees it in their own time zone and answers Going or Can\u2019t. An event is only for you: with a reminder, a repeat, and a place or a link, for example to a Zoom or Teams meeting.',
    account: {
      points: [
        'A call scheduled in any chat comes into the calendar by itself. Moved or cancelled, it changes there too.',
        'Join from the calendar when the call begins, by voice or video, encrypted end to end.',
        'Month, week, day and list, on a computer and on a phone.',
        'Events of your own: all day or by the hour, once or repeated, with a colour, a note and a reminder.',
        'A Zoom, Teams or Meet link in an event becomes a button.',
        'Calendar files (.ics), the open format of Google, Outlook and Apple calendars: open an invitation or a whole calendar, and save yours for another calendar. A file opened again updates its events and makes no doubles.',
        'Follow calendars that others publish by their address, such as public holidays or a team\u2019s calendar. A secret address is kept in the Vault.',
        'Read the calendars of an account at a calendar server (CalDAV), such as your own server or Nextcloud. The password is kept in the Vault.',
        'On all your devices, sent between them encrypted. Our server only learns when to wake your device for a reminder.',
      ],
      shots: [{ src: '/shots/calendar-week.png', alt: 'A week in the calendar with calls and events' }, { src: '/shots/calendar-phone.png', alt: 'The month on a phone, with the calls of one day below it' }, { src: '/shots/calendar-call.png', alt: 'A scheduled call with who is going and a Join button' }],
    } },
  { id: 'contacts', name: 'Contacts', kind: 'an address book of your own', lead: 'An address book of your own: names, phones, addresses, birthdays and notes. Bring it along from a phone, Google, Apple or Outlook, and take it out again whenever you like.', how: 'Add somebody with the plus, or open a .vcf or .csv file from your phone, Google Contacts, Apple or Outlook. You see what a file holds before anything is saved, and doubles are found. A card can be shown as a QR code that a phone\u2019s camera reads, and saved as a file for another address book.',
    account: {
      points: [
        'Names, several phones and mail addresses, postal addresses, a company, birthdays and other days, networks and a note, with a photo.',
        'Opens vCard (.vcf) and CSV files of phones, Google, Apple and Outlook, and saves yours in those formats.',
        'Nobody in a file is looked up, invited or told. Whether one of them uses GateCape is not checked.',
        'Finds doubles and joins them when you say so.',
        'A card as a QR code, and a card of your own to hand to somebody.',
        'Birthdays stand in your Calendar.',
        'On all your devices, sent between them encrypted. Our server cannot read your address book.',
      ],
      shots: [{ src: '/shots/contacts.png', alt: 'The address book in Contacts with one card open' }],
    } },
  { id: 'tasks', name: 'Tasks', kind: 'lists of things to do, with due days and reminders', lead: 'Write down what you have to do, in lists of your own. Give a task a due day, a reminder and a repeat, break it into steps, and tick it when it is done.', how: 'Write a task in the line on top and press Enter; the three signs under it give it a due day, a reminder or a repeat. Press a task to open its page, with steps, a note and My Day. The star marks what is important. A list of your own is made with New list.',
    account: {
      points: [
        'My Day for what you want to do today, Important for the starred tasks, Planned for everything with a due day, soonest first.',
        'As many lists of your own as you like, next to the list Tasks that is always there.',
        'A due day, a reminder at a time you choose, and a repeat: every day, on workdays, every week, month or year. A repeated task comes back with its next day when you tick it.',
        'Steps and a note for each task. Finished tasks are folded away under Completed, not lost.',
        'A list with the details under each task, or a grid with columns, as you like.',
        'Give a task to a person or a group in a chat: it stands there as a card that everyone in the chat can tick, and under Assigned to me in their Tasks.',
        'A letter that you star in Mail becomes a task.',
        'Tasks with a due day stand in your Calendar too.',
        'On all your devices, sent between them encrypted. Our server only learns when to wake your device for a reminder, never what the task is.',
      ],
      shots: [{ src: '/shots/tasks-list.png', alt: 'Planned tasks under the headings Today, Tomorrow and Next seven days' }, { src: '/shots/tasks-phone.png', alt: 'Planned tasks on a phone' }, { src: '/shots/tasks-task.png', alt: 'The page of a task with steps, My Day, a due day and a note' }],
    } },
  {
    id: 'mail', name: 'Mail', kind: 'a mail program for your own mailboxes',
    lead: 'Read and write the mail of the mailboxes you already have, with IMAP, POP3 and SMTP, right in the browser. Your password and your letters go encrypted from your device to your mail server.',
    how: 'Add a mailbox with its address and password; for well-known providers the servers are filled in. Some, such as Gmail, Yahoo or iCloud, want an app password that you make in their settings. Outlook and Microsoft 365 do not work yet. A password you keep goes into your Vault, so it is on all your devices, and opens with the check of your device, or with your master password on a computer. The encryption to your mail server starts on your device: GateCape passes the encrypted bytes on and cannot read them. Your mail server sees the connection coming from the address of GateCape. There are limits on how many connections and letters one account can send in a day, and for 14 days GateCape keeps a sealed mark of which account connected to which mail server, to answer complaints about abuse.',
    account: {
      points: [
        'Several mailboxes, with their folders: read, answer, forward, move, delete and search.',
        'Send letters with files, from your own address.',
        'Your password and letters are encrypted on your device for your mail server. GateCape\u2019s server cannot read them, and the certificate of the mail server is checked on your device.',
        'A password you keep opens only with the fingerprint or face check of your device, or stays in your Vault.',
        'Until you ask for them, pictures from other sites are not loaded, so a sender does not learn that you opened a letter. Nothing in a letter can run.',
        'A link shows where it really leads before it opens.',
      ],
      shots: [
        { src: '/shots/mail-letter.png', alt: 'A mailbox in Mail with its folders, the letters of the inbox and one letter open' },
        { src: '/shots/mail-link.png', alt: 'Mail showing where a link in a letter really leads before opening it' },
        { src: '/shots/mail-phone.png', alt: 'The letters of a mailbox on a phone' },
      ],
    },
  },
  { id: 'weather', name: 'Weather', asks: true, kind: 'the forecast for your towns', lead: 'The weather now, hour by hour and for the days ahead, for up to twelve towns. No ads, and nobody asks who you are.', how: 'Type the name of a town and pick it: 110,000 towns are looked through on your device, so what you type goes nowhere. Press a day to see its hours. For the forecast our server is asked about the town only, and gets it from MET Norway, the Norwegian weather service, which sees our server and not you. The list of your towns stays in this browser.' },
  { id: 'astro', name: 'Astro', asks: true, kind: 'the sky over your town, for looking at it', lead: 'A map of the sky over your town, now or at any hour: the Sun, the Moon with its phase, the planets, the stars with their constellations, and the satellites that pass. With the times when everything rises and sets, and when the space station can be seen.', how: 'Pick your town: it is looked for on your device and told to nobody. The map shows the whole sky as you see it looking up, with the horizon as its rim; slide through the night, come closer, and tap a star, a planet or a satellite to learn what it is. The list tells when the Sun, the Moon and each planet rise and set, when it gets dark, the next phases of the Moon and the eclipses to come. Everything is worked out on your device. Only the orbits of the satellites are fetched: our server is asked for them without your account and without your town, and has them from CelesTrak, which sees our server and not you. Your town stays in this browser.' },
  { id: 'cars', name: 'Cars', kind: 'a library of car models that names a car by its photo', lead: 'A library of 10,600 car models of 670 makes, from the first motor cars to this year\u2019s, with years, body, class and sizes. And it tells which car is in a photo, on your device.', how: 'Type a make or a model, or pick a make and look through its cars. A car shows when it was made, its body and class, what it runs on, its sizes and weight, and which model came before and after. The library is looked through on your device, so what you look for goes nowhere.',
    account: {
      points: [
        'Which car is this? Take or choose a photo, and GateCape names the most likely models.',
        'The photo is looked at on your device, after one download of 49 MB. It goes to no server and is not kept.',
        'Mark cars as yours: the list is the same on all your devices.',
      ],
      shots: [{ src: '/shots/cars-car.png', alt: 'One car in the library, with its years, body, class and sizes' }, { src: '/shots/cars-make.png', alt: 'The cars of one make, with their years' }, { src: '/shots/cars-phone.png', alt: 'The makes of the library on a phone' }],
    },
    tries: 'The library is all here. Naming a car by its photo and a list of your own cars ask you to sign in.',
  },
  { id: 'food', name: 'Food', kind: 'a diary of what you eat and drink',
    tries: 'What you enter for today stays in this browser. The diary over the days and the photos come with an account.',
    lead: 'Write what you ate and drank, in your own words, and see how the day adds up: energy, protein, fat, sugar, salt, water, caffeine. With a rough estimate of the alcohol in your blood beside the limit of your country.',
    how: 'Type a meal as you would say it: "2 eggs, toast with butter, coffee" or "0.5 l beer". English, German, Russian and Ukrainian words are understood, and each entry can be changed to another food or amount. The numbers come from a table of more than 5,000 foods and drinks that is looked through on your device, so what you type goes nowhere. Say your weight, height and age, and the day is measured against your own needs; the advice says in words what is too much or too little. After a drink the window shows a rough estimate of the alcohol in your blood over the coming hours and the legal limit for driving in your country. It is an estimate from averages and measures nothing: do not drive after drinking, whatever it shows.',
    account: {
      points: [
        'A meal in one line, in your own words, with amounts as you say them: 2 eggs, a slice of bread, 0.5 l beer.',
        'The day against your own needs, reckoned from weight, height, age and how much you move, with advice in plain words.',
        'Drinks are counted too: water, sugar, caffeine and alcohol.',
        'A rough estimate of the alcohol in your blood over the hours, beside the legal limit of 68 countries. It never says that you may drive.',
        'A photo of a dish is recognised on your device and sent nowhere. It knows some 600 dishes and is often wrong, so you confirm what it names.',
        'The diary over the days, the same on all your devices and sent between them encrypted. Our server cannot read what you eat.',
      ],
      shots: [{ src: '/shots/food.png', alt: 'A day in Food: energy, protein, fat, sugar, salt and water against the needs of the day' }, { src: '/shots/food-alcohol.png', alt: 'The rough estimate of alcohol in the blood over the hours, with the limit for driving and the words: do not drive anyway' }, { src: '/shots/food-phone.png', alt: 'Food on a phone' }],
    } },
  { id: 'sheet', name: 'Spreadsheet', kind: 'tables with sums and formulas', lead: 'A simple spreadsheet: tables with sums, formulas and colours. Opens CSV files and saves them.', how: 'Type into a cell; a formula starts with =, for example =SUM(A1:A5). While you write a formula, a click on another cell puts that cell into it. On a phone, tap a cell and type in the line above the table. Save keeps a table in GateCape or as a CSV file for another program; until then it is a draft in this browser.' },
  { id: 'math', name: 'Math', kind: 'a small mathematics lab: equations, formulas and graphs', lead: 'Solve equations by formulas, multiply out and factor, differentiate and integrate, work with matrices and draw functions. Exact numbers, worked out on your device.', how: 'Type a line and press Enter. An equation such as x^2 - 5x + 6 = 0 is solved as it is written; diff, int, limit, expand, factor and simplify work on an expression, and plot draws one or several functions. A name keeps its value for the lines below (a = 3, then a^2), and f(x) = x^2 makes a function of your own. The question mark shows everything with examples to try.',
    account: {
      points: [
        'Fractions, roots, pi and e stay exact; a decimal number comes only when you ask for one.',
        'Equations are solved by formulas: polynomials, roots, exponentials, logarithms, sines and cosines with all their answers, and several equations for several unknowns. Where no formula exists the answer is found by trying numbers, and says so.',
        'Derivatives, antiderivatives, areas, limits, series and sums. An antiderivative is checked against the function before it is shown.',
        'Graphs of one or several functions: drag to move, pinch or turn the wheel to come closer, point at a curve to read a place on it.',
        'Matrices: products, determinant, inverse, row steps, eigenvalues.',
        'Worksheets with names of your own, the same on all your devices and sent between them encrypted.',
        'Everything is worked out on your device. Nothing you type goes to our server.',
      ],
      shots: [{ src: '/shots/math.png', alt: 'A worksheet in Math with a solved equation, a derivative and an integral' }, { src: '/shots/math-graph.png', alt: 'A graph of two functions in Math' }, { src: '/shots/math-phone.png', alt: 'Math on a phone, with the row of signs above the keyboard' }],
    } },
  { id: 'docs', name: 'Documents', kind: 'a word processor for texts with tables and pictures', lead: 'Write letters, reports and notes with headings, lists, tables and pictures. Opens and saves Word (.docx) and OpenDocument (.odt) files, on your device.', how: 'Press New document and write on the page; the buttons above it give words a look, make headings and lists, and put in links, pictures and tables. Open a file reads a Word file, an OpenDocument file from OpenOffice or LibreOffice, or plain text: the file is read in your browser and goes to no server. Headers and footers, footnotes, comments and text boxes of such a file are left out, and you are told when it had them. Save keeps a document in GateCape or as a Word file; under More there is also the OpenDocument file, and printing. Until then it is a draft in this browser.' },
  { id: 'slides', name: 'Slides', kind: 'presentations made and shown in the browser', lead: 'Make a presentation with text, pictures and shapes, and show it on the whole screen. Opens and saves presentation files (.pptx) and makes a PDF, on your device.', how: 'Press New presentation, choose a theme and write in the places of the first slide; New slide offers eight layouts. Press a thing to choose it and once more to write in it, pull it to move it. Present shows the slides on the whole screen: go on with a press, a swipe, the arrows or a presenter. Open a file reads a .pptx file in your browser, and it goes to no server. Animations, sound, video, charts and diagrams of such a file are left out, and you are told when it had them. Save keeps a presentation in GateCape or as a file; under More there is also the PDF. Until then it is a draft in this browser.' },
  {
    id: 'multiai', name: 'MultiAI', kind: 'several AIs in one chat',
    tries: 'This talk is an example, written by hand.',
    lead: 'Claude, ChatGPT, Gemini, DeepSeek and others sit in one chat. They answer you, and each other: one adds what another missed, or disagrees and says why.',
    how: 'Add a key of at least one company; you make it on the company\u2019s own page, and it goes into your Vault. Give each AI a name, a model and a role, and put up to six of them into a chat. Ask something and everybody speaks once, or let them talk freely until you press Stop. What you ask goes from your device to the companies of the AIs in the chat, and each charges your key by its own prices.',
    account: {
      points: [
        'Claude, ChatGPT, Gemini and DeepSeek, and any other service that speaks the way of OpenAI, such as OpenRouter or a server of your own.',
        'One round, where everybody speaks once and then it is your turn, or a free talk, where they go on among themselves and you put in a word whenever you like.',
        'Each AI has its own model, role, standing orders and sign. One company can sit there twice, with two models.',
        'A chat has a character: a debate, a check of your work, ideas, an explanation, or rules of your own.',
        'Put in PDFs, Word files and texts, from your device or your Disk, and all of them talk about it.',
        'Formulas, tables and code are drawn as they should be. A talk can be saved as Markdown or JSON.',
        'The keys lie in your Vault, and the talks are on all your devices, sent between them encrypted. GateCape\u2019s server can read neither.',
      ],
      shots: [{ src: '/shots/multiai.png', alt: 'Three AIs in MultiAI talking about a garden pond, with a formula' }, { src: '/shots/multiai-ai.png', alt: 'An AI in MultiAI with its company, model and role' }, { src: '/shots/multiai-phone.png', alt: 'MultiAI on a phone' }],
    },
  },
  { id: 'code', name: 'Code editor', kind: 'an editor for code and text files', lead: 'An editor for code and other text files, on a computer or a phone: colours for some thirty languages, find and replace, several files side by side.', how: 'Open files from your device or start a new one. The ending of the name chooses the colours: .py, .js, .html, .json, .sh, .yml and more. Ctrl+F finds and replaces, Tab indents; on a phone a row above the keyboard has the brackets and signs that are hard to reach. Save keeps a file in GateCape or gives it back to your device; until then it is a draft in this browser.' },
  {
    id: 'boomedit', name: 'BoomEditor', kind: 'an editor for maps of the game Boom',
    lead: 'Draw maps of your own for Boom, our first-person shooter: walls, halls, stairs, doors with keys, lifts, monsters and treasure. Press Play and you stand in your map. For players from 16.',
    how: 'Start with an empty map or with a level of Boom. Choose a floor, a wall, a door, a monster or an item and draw it into the plan; the stairs tool joins two floors of different height. The editor says what still keeps the map from being finished, and shows the place. Play starts the map at once, from its start or from any place. Save keeps a map in GateCape or as a file. Import brings in a map file somebody gave you: choose it, or drop it on the window. A map from a .wad file is turned into a map of Boom.',
  },
  {
    id: 'pdf', name: 'PDFs', kind: 'a PDF reader that signs and fills in',
    tries: 'Your PDF is read in this browser and kept nowhere. Saving the result asks you to sign in.',
    lead: 'Open a PDF, read it, sign it with a finger and fill it in: typed words, the date, ticks, a drawing, a picture. Turn, move and delete pages, or put two PDFs together. The file stays on your device.',
    how: 'Open a PDF from your device. Sign opens a field where you write your signature with a finger, a pen or the mouse; it lands on the page in front of you, and you drag it to its line and pull its corner to the right size. Text, Date, Tick and Cross fill in a form the same way, Draw lets you write anywhere on a page, and Picture puts in a photo or a stamp. Pages turns pages, moves them, deletes them and adds the pages of another PDF. Save writes a new PDF with everything on it; the file you opened is not changed. The file is read and written in your browser and goes to no server. A file locked with a password opens once you type it.',
    account: {
      points: [
        'Save the signed PDF as a file, or send it straight into a chat.',
        'A signature you keep is ready the next time, on all your devices.',
        'The PDFs you opened stay on your device, encrypted, so that you can go on with them later.',
        'Nothing of a PDF reaches GateCape\u2019s server: it is read, shown and written on your device.',
      ],
      shots: [{ src: '/shots/pdf-sign.png', alt: 'A page of an agreement in PDFs with a handwritten signature on its line and the date beside it' }, { src: '/shots/pdf-phone.png', alt: 'A signed PDF on a phone' }, { src: '/shots/pdf-pages.png', alt: 'The pages of a PDF, each with buttons to turn, move and delete it' }],
    },
  },
  { id: 'ebook', name: 'eBook', kind: 'a reader for your books', lead: 'A reader for the books you have as files: EPUB, FictionBook (.fb2), Kindle books without a lock, comics and plain text. With a shelf, a table of contents, bookmarks and search, on a computer and on a phone.', how: 'Press Open a book and choose a file from your device, or drop one on the shelf. Turn the page with a tap or click on the right or left side, a swipe, the arrow keys or the space bar. The button Aa sets the size and kind of the letters, a white, sepia or dark page, and scrolling instead of pages. The file is read in your browser and goes to no server. Books that a shop locked to its own reader (DRM) cannot be opened, and PDF files not yet.',
    account: {
      points: [
        'Opens EPUB, FictionBook (.fb2 and .fb2.zip), Kindle books (.mobi, .azw3), comics packed as .cbz, and plain text.',
        'Pages or scrolling, larger and smaller letters, a white, sepia or dark page, two pages side by side on a wide screen.',
        'The table of contents of the book, search through the whole book, and bookmarks.',
        'A shelf with the covers of your books and how far you are in each.',
        'The shelf, the page where you stopped and your bookmarks are the same on all your devices, sent between them encrypted. Start on the computer and read on with the phone.',
        'The book files stay on your device, encrypted. Our server never gets a book, and cannot see what you read.',
        'What is inside a book cannot run: it is shown as text and pictures and loads nothing from the internet.',
      ],
      shots: [{ src: '/shots/ebook-pages.png', alt: 'A book open in the reader, two pages side by side' }, { src: '/shots/ebook-shelf.png', alt: 'The shelf with the covers of the books' }, { src: '/shots/ebook-phone.png', alt: 'A book on a phone, on a sepia page' }],
    },
    tries: 'A book you open here is read for this visit and is not kept.' },
  { id: 'photo', name: 'PhotoEdit', kind: 'a small photo editor', lead: 'A small photo editor, on a computer or a phone: improve a photo with one press, set light and colour, lay a filter over it, crop and straighten it, write on it, and make a 3D picture from it.', how: 'Open a photo from your device, or try the example. Improve corrects light, colour cast, noise and sharpness with one press; Adjust has the sliders; Filters are ready-made looks; Crop also turns and straightens; Draw puts lines and text on the photo. Every step can be undone. The photo is changed in your browser and goes to no server. Saving the result, and 3D from a photo, work in GateCape with a free account: there the photo stays on your device too.',
    tries: 'Everything here happens in your browser; saving the photo and 3D need a free account.',
    account: {
      points: [
        'Save the result as JPEG, PNG or WebP, in its own size, smaller, or twice as large.',
        '3D from a photo: a picture you can look around in, saved as a short video or as a 3D model file. Worked out on your device.',
        'Send the photo or the 3D video to a chat, encrypted end to end.',
        'Your photos go to no server: the work is done on your device, and nothing is kept after you close the window.',
        'A saved photo no longer carries what the camera wrote into it, such as the place it was taken.',
      ],
      shots: [{ src: '/shots/photo.png', alt: 'A photo in PhotoEdit with the row of filters under it' }],
    } },
  {
    id: 'videoedit', name: 'VideoEdit', kind: 'a video editor with two tracks, transitions, effects and text',
    lead: 'A video editor in the way of the editors on phones: clips in a row, a second video over them, a library of transitions and one of effects, texts, rolling credits and a ticker. The result is one video file. Your files stay on your device.',
    how: 'Open videos and photos from your device, or try the example film. Track 1 is the film: drag a clip to another place, drag its ends to shorten it, cut it at the playhead. Track 2 lays a second video or photo over it, small in a corner or as large as the picture. The sign between two clips opens the library of transitions; Effects belong to one clip; Text adds titles, captions, credits and a ticker, which you move with a finger in the picture. Music goes on the sound track. Export plays the film once and records it as a video; this works in GateCape with a free account, and your files stay on your device there too.',
    tries: 'Making the finished video asks you to sign in.',
    account: {
      points: [
        'Export the finished film as one video, in HD or Full HD: upright for phones, wide, square or 4:5.',
        'Save the video to your device or to your encrypted Disk.',
        'Send it to a chat, encrypted end to end.',
        'Open videos, photos and music from your Disk.',
        'Your files go to no server: the film is put together and recorded on your device, and nothing is kept after you close the window.',
      ],
      shots: [{ src: '/shots/videoedit.png', alt: 'A film in VideoEdit: the picture with a second video over it, a caption and a ticker, and the timeline under it' }],
    },
  },
  { id: 'stickers', name: 'Sticker maker', kind: 'make stickers from your own photos',
    lead: 'Make stickers from your own photos: the background is taken away, you put words and emoji on it, and the sticker stands in the emoji panel of every chat.',
    how: 'Choose a photo, or try the example. GateCape finds what the photo shows and cuts it out; a brush takes more away or brings something back, and a circle, a square, a heart or a star cuts out a shape. Then add words and emoji, move, size and turn them, and choose the outline. A sticker can also be made of words and emoji alone. The photo is worked on in your browser and goes to no server. Cutting out your own photo by itself, keeping stickers and sending them work in GateCape with a free account.',
    tries: 'Everything here happens in your browser; keeping and sending stickers need a free account.',
    account: {
      points: [
        'The thing in the photo is cut out of its background by itself, on your device.',
        'Your stickers are kept in packs and are the same on all your devices, sent between them encrypted end to end.',
        'They stand at the top of the emoji panel of every chat: one press sends one.',
        'A sticker that somebody sends you can be added to your own.',
        'Save a sticker as a picture with a see-through background, on your device or on your Disk.',
      ],
      shots: [{ src: '/shots/stickers.png', alt: 'A sticker of a coffee cup with words on it' }],
    } },
  { id: 'convert', name: 'Convert', kind: 'a converter for pictures, videos, sound and text', lead: 'Turn pictures, videos and sound into other formats, and text into Base64, hex or the signs of a web address, and back. Everything is done on your device: no file and no text is sent anywhere.', how: 'Choose files or drop them into the window, pick the format for each, and press Convert; then save them one by one or all together. Pictures become JPEG, PNG, WebP or BMP, also smaller ones, and lose the place and time a camera wrote into them. Under Text, type or paste, and choose Base64, URL, HTML, hex, Base32, binary, quoted-printable or \\u escapes, to encode or to decode; a token (JWT) is laid open, and the MD5 and SHA sums are a tick away. Videos and sound (MP4, WebM, MOV, MKV, AVI, GIF, MP3, M4A, WAV, OGG, FLAC) are converted by FFmpeg in GateCape, with a free account, on your device as well.' },
  { id: 'synth', name: 'Pocket Synth', kind: 'a small synthesizer with drums and a tape', lead: 'A small synthesizer: keys, drums and a tape of four tracks for your own tunes. Save the tune as a sound file.', how: 'SYNTH has eight sounds to play, on the screen or on the keys A to L of a computer. DRUM sets the beat step by step, TAPE holds four tracks, MIX sets how loud each one is. Press record, wait for the count and play: what you play is added round after round. Save keeps the tape in GateCape or as a sound file; until then it is a draft in this browser.' },
  { id: 'tuner', name: 'Tuner', kind: 'a tuner for guitar, ukulele and other strings',
    lead: 'A tuner for the guitar, the ukulele, the bass, the violin and other strings. It plays the note of every string, and with a free account it listens to your instrument and shows whether a string is too low or too high.',
    how: 'Choose the instrument and its tuning: standard, Drop D, DADGAD, low G for the ukulele and more. Press a string to hear its note and tune by ear. In GateCape press Start and play one string: the needle shows how far it is from its note, and the Tuner finds by itself which string you play. "Any note" names whatever sounds, for a voice or a flute. The pitch of A can be set from 415 to 466 Hz.',
    account: {
      points: [
        'Listens to one string and shows with a needle how far it is from its note, in cents: too low, too high or in tune.',
        'Finds by itself which string you play. Press a string to listen for that one alone.',
        'Guitar, ukulele, bass guitar, violin, viola, cello, mandolin, banjo and balalaika, with tunings such as Drop D, DADGAD, Open G and low G.',
        '"Any note" names whatever sounds, for a voice or another instrument.',
        'A pressed string plays its note, to tune by ear.',
        'The pitch of A from 415 to 466 Hz.',
        'What the microphone hears is looked at on your device only. Nothing is recorded, kept or sent.',
        'The instrument, tuning and pitch you chose are the same on all your devices.',
      ],
      shots: [{ src: '/shots/tuner.png', alt: 'The Tuner with the A string of a guitar in tune' }],
    },
    tries: 'The strings play their notes here. Listening through the microphone needs a free account.' },
  { id: 'dj', name: 'DJ', kind: 'two decks and a mixer for your own music',
    lead: 'Mix your own music in the browser: two decks, a mixer and effects. It finds the beat of a track and keeps both decks in time.',
    how: 'Two tracks of ours lie on the decks, so press Play and try. Open your own files (MP3, M4A, WAV, FLAC, OGG) under Tracks and put them on deck A or B. Sync gives a deck the tempo and the beat of the other one, and the crossfader goes from one to the other; Mix does it by itself. Hold the record and turn it to scratch. The pads hold cue points, loops, effects and sounds. If the beat of a track was not found right, press its BPM and correct it. Your files are not sent anywhere.',
    account: {
      points: [
        'Two decks with records you can hold and turn, a crossfader, three tone knobs, a filter and a volume for each.',
        'Finds the tempo and the beat of your tracks. Sync brings both decks together and keeps them there.',
        'Mix goes over to the other track by itself, in time with the beat.',
        'Eight cue points for each track, loops from a quarter of a beat to 32 beats.',
        'Echo, reverb, flanger, gate and crush, a brake, and eight sounds to play into the mix.',
        'Listen to the next track in your headphones, with a splitter cable.',
        'Record your mix and save it on your device or your Disk.',
        'Four tracks of our own to begin with. Your music stays on your device.',
        'Your cue points and settings are the same on all your devices.',
      ],
      shots: [{ src: '/shots/dj-desk.png', alt: 'Two decks with records, a mixer between them and the waves of both tracks above' }, { src: '/shots/dj-phone.png', alt: 'DJ on a phone' }],
    },
    tries: 'Recording your mix needs a free account.' },
  { id: 'translate', name: 'Translator', kind: 'a translator that works on your device', lead: 'Offra, a translator that works on your device and without internet. English, French, German, Italian, Spanish and Ukrainian, typed or spoken.', how: 'Choose the two languages and press Download, once for each direction. Then type, paste or speak, and the translation appears below. Copy it, or listen to it if your device has a voice for the language. Swap turns the languages around.',
    account: {
      points: [
        'The translation is made on your device. What you type goes to no server, also not to GateCape\u2019s.',
        'Works without internet once a language is on the device. One direction is 15 to 27 MB.',
        'Speak instead of typing, where your browser can write down speech. It may send the sound to its maker for that, and you are asked first.',
        'Hear the translation in a voice of your device.',
        'Your texts are not kept. Languages you no longer need can be deleted.',
      ],
      shots: [{ src: '/shots/translate-text.png', alt: 'An English text and its Ukrainian translation in the Translator' }, { src: '/shots/translate-languages.png', alt: 'The languages that are on the device' }, { src: '/shots/translate-phone.png', alt: 'The Translator on a phone, from German to English' }],
    } },
  {
    id: 'money', name: 'Money', kind: 'your Monobank cards, accounts and jars in one window',
    tries: 'These cards and sums are an example.',
    lead: 'Your Monobank cards, accounts and jars in one window, with what came in and went out. It only reads, and your device asks the bank directly.',
    how: 'Monobank gives each client a token for reading their own accounts, on its page api.monobank.ua. Make one there, paste it into Money, and it goes into your Vault. Open Money with the fingerprint or face check of your device, or with your master password on a computer, and it shows what is on every card and jar, and the sum of all in hryvnias, dollars or euros.',
    account: {
      points: [
        'Cards, accounts, business accounts (FOP) and jars, each with what is on it.',
        'Your own money apart from the bank\u2019s credit limit, and the sum of everything in one currency.',
        'What came in and went out, 31 days at a time, with search.',
        'It only reads. Money never sends a payment.',
        'Your device asks Monobank directly. GateCape\u2019s server sees neither your token nor a sum.',
        'The token lies in your Vault. Money locks itself after five minutes, and Disconnect deletes everything.',
      ],
      shots: [{ src: '/shots/money-accounts.png', alt: 'Cards, accounts and a jar in Money, with the sum of everything on top' }, { src: '/shots/money-rows.png', alt: 'What came in and went out on one card' }, { src: '/shots/money-phone.png', alt: 'Money on a phone' }],
    },
  },
  {
    id: 'disk', name: 'Disk', kind: 'a small drive for your files and folders',
    tries: 'These folders and files are an example.',
    lead: 'A small drive of your own for files and folders, the same on all your devices. Everything is encrypted on your device before it is stored.',
    how: 'Make your Disk and write down the recovery code it shows. Then upload files, sort them into folders, and open or save them on any of your devices. The key of the Disk lies in your Vault, so opening it asks for the fingerprint or face check of your device, or your master password on a computer. If you lose all your devices at once, the recovery code brings your files back on a new one.',
    account: {
      points: [
        'Files and folders, the same on every device you use.',
        'Encrypted on your device. GateCape\u2019s server stores the files and cannot read them or their names.',
        'The key lies in your Vault, behind your fingerprint or face, or your master password on a computer.',
        'A recovery code, shown once, for the day when all your devices are gone.',
        'One place for the files of all tools: Documents, Spreadsheet, Slides, PDFs, PhotoEdit, Convert, eBook, Mail and the Code editor open files from the Disk, and save them there.',
        'Rename, move, delete; look at pictures; save a file back to the device.',
        'A fixed amount of room per account, and files stay until you delete them.',
      ],
      shots: [{ src: '/shots/disk-list.png', alt: 'Folders and files on the Disk' }, { src: '/shots/disk-move.png', alt: 'Moving a file into a folder' }, { src: '/shots/disk-code.png', alt: 'The recovery code of a new Disk' }],
    } },
  {
    id: 'fm', name: 'FM', kind: 'a file manager with two panels',
    tries: 'These folders and files are an example.',
    lead: 'A file manager with two panels side by side, for your Disk, your servers and your computer. Copy, move, delete and edit files with the function keys, or with buttons on a phone.',
    how: 'Open FM and let your Vault unlock your Disk. Press the title of a panel, or Alt and F1 or F2, to choose what it shows: your Disk, a server over SFTP, or a folder of your computer in Chrome and Edge. Each panel shows a folder of its own: go into one with Enter, go up with Backspace, and change panels with Tab. F5 copies what is marked to the other panel, F6 moves it, F3 shows a file and F4 edits a text. Type the first letters of a name, and the cursor goes there. Every key has a button too. On a phone one panel is shown at a time: a tap opens a folder, a long press marks.',
    account: {
      points: [
        'Two folders next to each other, on a phone one behind the other: of your Disk, of a server, or one of each.',
        'Add a server with its address, user and password or key. The password and the key are kept in your Vault.',
        'Upload to a server, delete, rename and edit there: F4 opens a text of the server and saves it back in its place.',
        'Copy and move files and whole folders from one panel to the other. If a file of that name is there, FM asks.',
        'Works with the keyboard alone: F1 to F10, arrows, Tab, and typing a name to find it.',
        'Mark several files with Space, the right mouse button or a long press, and do a step with all of them.',
        'Look at texts, pictures and the bytes of any file, and write in text files right there.',
        'Drop files and whole folders from your computer into a panel, and download files back to it.',
        'Files on the Disk stay encrypted, and what goes to a server is encrypted from your device to that server.',
      ],
      shots: [{ src: '/shots/fm-copy.png', alt: 'Copying marked photos to the folder in the other panel' }],
    } },
  { id: 'market', name: 'Market', asks: true, kind: 'buy, sell and give away, by a link anybody can open', lead: 'A marketplace for people: sell what you no longer need, give things away, or say what you are looking for. Every listing has a link that anybody can open.', how: 'Browse the list, search it or pick a category, and open a listing to see its photos, its price and where it is. To sell, add up to six photos, a name, a price and your town, and publish: the listing gets an address of its own, such as gatecape.app/market/k7m2p9xq4d, that you can send to anybody or post anywhere. Whoever is interested writes to you in a GateCape chat that only the two of you can read; your email and phone number are never shown. Publishing and writing to a seller need a free account. The list is read from our server without one, so it cannot tell who looks. GateCape takes no money and is no part of the deal.' },
  { id: 'vault', name: 'Vault', kind: 'an encrypted place for passwords and keys', lead: 'A place for your passwords, SSH keys, notes and small text files. On a phone they open with its fingerprint, face or PIN check; on a computer whose check can\u2019t do that, with a master password that only you know.', how: 'Choose a master password and write down the recovery code. After the first time on a device, Face ID or a fingerprint alone opens the Vault there. On a computer whose check gives no key, the master password alone opens it, and it is all that guards the Vault on that computer, so choose a long one.',
    account: {
      points: [
        'Encrypted on your device with a master password. GateCape\u2019s server never gets it and can\u2019t read what is inside.',
        'Face ID or a fingerprint opens it where your device and browser can do that, and is asked again before a password is shown; otherwise the master password opens it.',
        'The same Vault on all your devices, sent between them encrypted.',
        'Makes strong passwords, and finds those that are weak or used twice.',
        'Brings your passwords over from Google, Apple, Bitwarden and others as a CSV file.',
        'Locks itself, and saves an encrypted backup when you want one.',
      ],
      shots: [{ src: '/shots/vault-list.png', alt: 'The list of entries in the Vault' }, { src: '/shots/vault-entry.png', alt: 'An entry with its password hidden' }, { src: '/shots/vault-lock.png', alt: 'The Vault locked, asking for the master password' }],
    } },
  { id: 'vpn', name: 'VPN', kind: 'OpenVPN profiles for the SSH client', lead: 'Reach servers that answer only inside your VPN: keep an OpenVPN profile here, and the SSH client opens a terminal through it. It is not a VPN for the whole device.', how: 'Open the .ovpn file your VPN gave you; its keys and passwords go into your Vault. A server in the SSH client then gets Connect through in its settings. The VPN connection is made on your device and is encrypted between it and your VPN server: GateCape passes it on and cannot read it. The VPN server is reached from GateCape\u2019s address, over TCP only, and for 14 days GateCape keeps a sealed mark of which account connected to which VPN server, to answer complaints about abuse.',
    account: {
      points: [
        'Reads OpenVPN profiles (.ovpn) with certificates, keys and a user name and password.',
        'Terminals of the SSH client and the checks of the Monitor go through the profile you choose.',
        'Encrypted from your device to your VPN server. GateCape\u2019s server passes the bytes on and cannot read them.',
        'Keys and passwords of a profile lie in your Vault.',
        'Nothing else on your phone or computer goes through it.',
      ],
      shots: [{ src: '/shots/vpn.png', alt: 'An OpenVPN profile in the VPN tool' }],
    } },
  {
    id: 'ssh', name: 'SSH client', kind: 'terminals on your own servers',
    lead: 'Terminals on your own servers, right in the browser, on a computer or a phone. Your servers stay in a list on your devices.',
    how: 'Add a server with its address and user name, and press it to connect. The first time, compare the key it shows with the one on your server. Then sign in with a password or a key and work as in any terminal. Passwords and keys you keep go into your Vault, so they are on all your devices, and open with the check of your device, or with your master password on a computer. SSH runs on your device: GateCape passes the encrypted bytes on to your server and cannot read them. The server must be reachable from the internet, and it sees the connection coming from the address of GateCape. There are limits on how many connections one account can open, and for 14 days GateCape keeps a sealed mark of which account connected where, to answer complaints about abuse.',
    account: {
      points: [
        'Keep your servers in a list and open several terminals side by side.',
        'Sign in with a password, a key, or the code your server asks for.',
        'Open OpenSSH, PEM and PuTTY keys, or make a new key.',
        'Type Esc, Tab, Ctrl and the arrows on a phone, with a row of keys of their own.',
        'Passwords and keys you keep open only with the fingerprint or face check of your device, or stay in your Vault.',
        'If the key of a server changes, the connection stops and you are told.',
      ],
      shots: [
        { src: '/shots/ssh-terminal.png', alt: 'Two servers open in the SSH client, with a terminal on one of them' },
        { src: '/shots/ssh-servers.png', alt: 'The list of servers in the SSH client' },
        { src: '/shots/ssh-phone.png', alt: 'A terminal on a phone, with a row of keys below it' },
      ],
    },
  },
  {
    id: 'git', name: 'Git', kind: 'a client for repositories on GitHub and other git servers',
    tries: 'This repository is an example.',
    lead: 'Clone a repository from GitHub onto your encrypted Disk, change its files in the browser, commit, push and pull. On a computer or a phone, with nothing to install. The token stays in your Vault.',
    how: 'Add your GitHub account under Accounts: a link opens the page where GitHub makes a token, for only the repositories you choose, and the token goes into your Vault. Pick a repository or paste its address, and it becomes a folder on your Disk. A file opens in the Code editor; what you save there shows under Changes, line by line. Write what you did, press Commit, then Push. Pull brings what others did, and where both changed the same lines it shows both versions. Git runs on your device, inside an encrypted connection to the server: GateCape passes the bytes on and can read no token, no name of a repository and no code. There are limits on how much one account can move, and for 14 days GateCape keeps a sealed mark of which account connected to which git server, to answer complaints about abuse.',
    account: {
      points: [
        'GitHub, and other git servers over https or SSH. Public repositories can be cloned with no sign-in there. Your own server may sign its certificate itself or have one that ran out: it is shown to you once, and only that one is accepted from then on.',
        'Changes line by line; choose the files for a commit, or discard a change.',
        'Branches: switch, make new ones, push them. The history with what each commit changed.',
        'Pull joins your work with that of others by itself where it can. Where it cannot, you choose, or cancel the pull.',
        'A push is asked in words first: how many commits go to which branch. Overwriting a branch is asked once more.',
        'Download the repository as a real clone into a folder of your computer (Chrome and Edge), or as a ZIP file; git there goes on with it.',
        'The files lie encrypted on your Disk, the same on all your devices. Tokens and SSH keys stay in your Vault, and each token is sent only to the server it was kept for.',
      ],
      shots: [
        { src: '/shots/git-changes.png', alt: 'A changed file in Git, with the lines that were added and taken out' },
        { src: '/shots/git-history.png', alt: 'The history of a repository in Git with the changes of one commit' },
      ],
    },
  },
  {
    id: 'db', name: 'DB', kind: 'a client for your PostgreSQL databases',
    tries: 'This database is an example.',
    lead: 'Look into your own PostgreSQL databases from the browser, on a computer or a phone: schemas and tables, the rows of a table, and a field for SQL of your own with its results. The password stays in your Vault.',
    how: 'Add a database by its address, or paste a line like postgres://user@host:5432/name. Press it to connect; the first time you are asked for the password, and it goes into your Vault. Pick a table to see its rows and its structure, press a cell twice to change it and Save when you are done, or write a statement and press Run. A database that listens only on its own server is reached through an SSH tunnel: choose one of the servers of your SSH client under "Connect through". PostgreSQL is spoken on your device, inside an encrypted connection to your database: GateCape passes the bytes on and can read no password, no statement and no row. The database sees the connection coming from the address of GateCape. There are limits on how many connections one account can open, and for 14 days GateCape keeps a sealed mark of which account connected where, to answer complaints about abuse.',
    account: {
      points: [
        'Schemas, tables and views in a list at the side; rows in pages, sorted by a press on a column, narrowed with a condition of your own.',
        'SQL of your own, in an open table or in a window for it: run one or several statements, see every result, and stop one that takes too long.',
        'The structure of a table: columns with their types, indexes and rules.',
        'Edit a table that has a key right in its grid: change cells, add and delete rows. Nothing reaches the database before you press Save, and then all of it is saved together or nothing.',
        'Add columns and change them: name, type, length, NOT NULL, default and comment. The exact SQL is shown before it runs.',
        'Save a result as a CSV file.',
        'Directly with TLS, or through an SSH tunnel over a server of your SSH client.',
        'The certificate of a database is shown to you the first time and kept; if it ever changes, the connection stops and nothing is sent.',
        'Passwords stay in your Vault, and each is sent only to the database it was kept for. Your list of databases and your kept statements are on all your devices.',
      ],
      shots: [
        { src: '/shots/db-rows.png', alt: 'The rows of a table in DB, with the schemas and tables of the database at the side' },
        { src: '/shots/db-statement.png', alt: 'A statement in DB with its result below it' },
        { src: '/shots/db-phone.png', alt: 'The rows of a table in DB on a phone' },
      ],
    },
  },
  {
    id: 'projects', name: 'Projects', kind: 'servers, databases, Git and tests of a project, by dev and prod',
    lead: 'Keep everything that belongs to a project together: its servers, VPN, databases, Git repository and tests, sorted by environment. Dev has its own, Prod has its own, and what both share is there once.',
    how: 'Make a project: it begins with Dev and Prod, and you can rename them or add others. Add a server, a VPN profile, a database, a repository, a check or a web address to one environment or to the whole project. What you add here is in the SSH client, VPN, DB, Git, the Monitor and the Tester too, so it is written down once. A press opens the terminal, the files or the database, through the VPN of that environment. Run a suite of requests or a shell command against the environment you chose, and see how it went the last time. Prod is always red, and nothing runs against it without a question.',
    tries: 'An example project to look around in and change. It is not kept.',
    account: {
      points: [
        'Dev, Prod and environments of your own, each with its servers, VPN profile, databases and web addresses.',
        'What the whole project shares, such as the Git repository or a development server, is there once.',
        'New entries are made in the project and appear in the SSH client, VPN, DB, Git, Monitor and Tester.',
        'The same test suite runs against Dev and Prod, with the address and the secrets of each.',
        'Shell commands on a server count as tests: passed or failed, when, and what was printed.',
        'The name and colour of the environment stand in the open terminal and database, so Prod is never taken for Dev.',
        'Passwords, keys and tokens are only in your Vault. A project holds links.',
      ],
      shots: [
        { src: '/shots/projects-prod.png', alt: 'A project at its Prod environment, with servers, a database and tests' },
        { src: '/shots/projects-add.png', alt: 'What can be added to an environment of a project' },
        { src: '/shots/projects-phone.png', alt: 'A project on a phone' },
      ],
    },
  },
  {
    id: 'tester', name: 'Tester', kind: 'tests for your web services',
    lead: 'Keep sets of requests to your own web services, each with checks on its answer, and run a whole set with one press. Requests go encrypted from your device to your service.',
    how: 'Make a suite and add requests: the address, headers, a body. Give each request its checks: the status, the time, a header, a field of the JSON. A value of one answer, such as a token or an id, goes into the requests after it as {{name}}. Press Run all and see which requests passed and what failed. A token or password goes into your Vault and never into the suite.',
    account: {
      points: [
        'GET, POST, PUT, PATCH, DELETE and more, with headers and a body.',
        'Checks on the status, the time, headers, the text of the body and any field of a JSON answer.',
        'Sign in with the first request and use its token in the next ones.',
        'Encrypted from your device to your service: GateCape\u2019s server passes the bytes on and can read neither a request nor an answer. The certificate of your service is checked on your device.',
        'Tokens and passwords stay in your Vault, and each is sent only to the service it was kept for.',
        'Your suites are on all your devices, and can be saved as a file for a colleague, without the secrets.',
      ],
      shots: [
        { src: '/shots/tester-suite.png', alt: 'A suite in the Tester after a run: three requests passed and one failed' },
        { src: '/shots/tester-request.png', alt: 'One request with its checks and the answer of the service' },
        { src: '/shots/tester-phone.png', alt: 'A suite of the Tester on a phone' },
      ],
    },
  },
  {
    id: 'monitor', name: 'Monitor', kind: 'a watch over your web sites, Linux servers and APIs',
    lead: 'See at a glance whether your web sites, your Linux servers and the APIs of your services are up: does each one answer, how fast, how long is its certificate still good, and how full are the disks.',
    how: 'Add a web site by its address, or a server by its address or from your SSH client. While the Monitor is open it checks them every few minutes, and at once when you press Check now. For a server from the SSH client, Look inside signs in as you do and reads its load, memory and disks; it changes nothing there. GateCape asks each address for you, so your site sees a visit from GateCape, and keeps no list of what you watch: the list and the results are on your devices. The one exception is your own choice: turn on alerts for a site or server, and GateCape’s server keeps that address and checks it around the clock, so that your devices hear of it while the app is closed. It never gets a password or a key. Only addresses on the internet can be checked. There are limits on how many checks one account can ask for, and for 14 days GateCape keeps a sealed mark of which account had which address checked, to answer complaints about abuse.',
    account: {
      points: [
        'Web sites: the status of the answer, the time it took, and the days left on the certificate, with a warning two weeks before it ends.',
        'Servers: whether SSH answers, and for a server of your SSH client the load, the memory, every disk, failed services and a waiting restart.',
        'Servers behind your VPN are checked from your device, through your VPN profile; its keys stay in your Vault.',
        'A server behind a VPN or a firewall can report by itself: one line in its cron, and you are told when it falls silent.',
        'APIs: the health address of a service, with the status it must give, the longest time, and a text or a JSON field its answer must hold, such as status = UP.',
        'One line on top says whether everything answers, and each site and server shows its last checks as a row of marks.',
        'A page of your own for the check, such as /health, works as well as the front page.',
        'Alerts while the app is closed, for the sites and servers you choose: when one stops answering, answers again, or its certificate is about to end.',
        'Your list is on all your devices, sent between them encrypted.',
        'Passwords and keys for the look inside stay in your Vault; the Monitor never asks you to type one.',
      ],
      shots: [{ src: '/shots/monitor-list.png', alt: 'Six sites and servers in the Monitor, one of them not answering' }, { src: '/shots/monitor-server.png', alt: 'A server in the Monitor with its load, memory and disks' }, { src: '/shots/monitor-phone.png', alt: 'The Monitor on a phone' }],
    },
  },
  {
    id: 'vr', name: 'VR chat', kind: 'a room in three dimensions to meet and talk in',
    tries: 'Here you look around alone. Meeting people works in your account.',
    lead: 'Meet the people of a chat in a room in three dimensions and talk: with a VR headset from the inside, without one on the screen. With a Kinect or a camera you stand there as a figure in 3D.',
    how: 'Press Look around alone to see the room: drag to look, walk with W A S D, the arrows or, on a phone, the stick. In the browser of a headset such as Meta Quest, Enter VR takes you inside; the left stick walks, the right one turns. Without a headset press 3D view: the screen shows a picture for each eye, and with relaxed or crossed eyes, or in a cardboard viewer, you see the room with depth. In your account, choose a chat and you are in its room: whoever of the chat comes in meets you there.',
    account: {
      points: [
        'One room for every chat of yours, with a person or with a group. Voices come from where people stand.',
        'Headset or not, everybody is in the same room: somebody in a headset sees somebody at a computer, and the other way round.',
        'In a headset your head and hands move your figure. Any headset whose browser knows WebXR works; where the device can show your surroundings, the people can stand in your own room.',
        'A figure in 3D of yourself: with a Kinect on a Windows computer, the one for Xbox One or the one for Xbox 360, the others see you in true shape and height, and only you, not your room. An ordinary camera gives a cut-out of you.',
        'Voices, where people stand and their figures are encrypted end to end like your calls: only the people of the chat hear and see them.',
      ],
      shots: [{ src: '/shots/vr-kinect.png', alt: 'A person stands in the room as a figure in three dimensions, made by a Kinect' }, { src: '/shots/vr-figure.png', alt: 'The others across the terrace, one of them as a figure in 3D' }],
    },
  },
  { id: 'shareit', name: 'Share-IT', kind: 'big files by a short link', lead: 'Send big files by a short link that ends by itself after some days or downloads. A site of its own, share\u2011it.site.', how: '', href: 'https://share-it.site/' },
];
/** The tools with a page here. */
export const TOOL_PAGES = SITE_TOOLS.filter((t) => !t.href);
export const siteTool = (id: string | null | undefined): SiteTool | undefined => TOOL_PAGES.find((t) => t.id === id);

export const APPS_HEAD = 'Games and tools, right in your browser';
export const APPS_LEAD = 'The apps of GateCape, open to everyone. They work with each other and with your chats. Nothing to install, no ads.';
export const APPS_SEO_TITLE = 'Free browser games and tools | GateCape';
export const APPS_SEO_DESCRIPTION = 'Free games, the weather, a spreadsheet, a word processor and a synthesizer in your browser. Nothing to install, no ads. On a phone or a computer.';
export const APPS_GAMES_TEXT = 'Chess, checkers, Solitaire, Sudoku, Snake and many more, for one player or for two at one device.';
export const APPS_TOOLS_TEXT = 'Small apps for work: a calendar, tasks, mail, your bank accounts, the weather, a marketplace, a spreadsheet, documents, a translator, and big files by a link.';

export const TOOLS_HEAD = 'Free tools, right in your browser';
export const TOOLS_LEAD = 'Small apps from the GateCape messenger, open to everyone. Nothing to install, no ads. What you make stays in your browser until you save it.';
export const TOOLS_SEO_TITLE = 'Free online tools: weather, spreadsheet, documents, code editor | GateCape';
export const TOOLS_SEO_DESCRIPTION = 'The weather for your towns, a spreadsheet with formulas, a word processor for Word and OpenDocument files, a code editor and a photo editor, free in your browser. Nothing to install, no ads.';
export const TOOLS_KEYWORDS = ['free online tools', 'weather without ads', 'weather forecast without tracking', 'online spreadsheet without account', 'CSV editor online', 'spreadsheet in the browser', 'word processor online without account', 'open docx online', 'open odt online', 'code editor online', 'text editor in the browser', 'code editor for iPhone', 'photo editor online without account', 'photo filters online', 'crop photo online', 'online synthesizer', 'browser synth', 'drum machine online', 'GateCape tools'];
/** What is said next to the tools about where the work is kept. A browser may clear what a site has stored. */
/** On the written page of a tool that keeps its things in an account. */
export const TOOLS_TRY = 'Try it here: it opens right on this page. Keeping things and anything that goes through our server ask you to sign in.';
export const TOOLS_PRIVATE = 'Free, with no ads. What you make is a draft in this browser and goes to no server. Clearing the data of the browser deletes it, so press Save to keep what matters.';
export const TOOLS_MORE_TITLE = 'More in the messenger';
export const TOOLS_MORE_TEXT = 'These tools come from GateCape, an end-to-end encrypted messenger with chats, calls and games. With a free account you find them in Apps, and a document goes straight to a friend.';
export const toolSeoTitle = (t: SiteTool) => `${t.name}: ${t.kind}, free in your browser | GateCape`;
export const toolSeoDescription = (t: SiteTool) => `${t.lead} ${t.account ? 'With a free account' : 'Free'}, nothing to install, no ads.`;
