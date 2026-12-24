/** The meetups' words. Georgian is the app's language; English and Russian follow the language switch. */
import { useLangStore } from '@/store/langStore';

const ka = {
  title: 'ივენთები', sub: 'ლექციები და შეხვედრები ცოცხლად', create: 'ივენთის შექმნა', createShort: 'შექმნა',
  liveNow: 'პირდაპირ ახლა', upcoming: 'მალე', past: 'გასული', live: 'პირდაპირ',
  emptyTitle: 'ჯერ არაფერია დაგეგმილი', emptyText: 'ჩანიშნე პირველი ლექცია: აირჩიე სფერო, დრო და მოიწვიე მსმენელი.',
  going: 'მოვალ', goingDone: 'მოვალ ✓', goingCount: (n: number) => `${n} მოვა`, seats: (n: number, c: number) => `${n}/${c} ადგილი`, full: 'ადგილები შეივსო',
  enter: 'შესვლა', back: 'დაბრუნება', start: 'ეთერის დაწყება', edit: 'რედაქტირება', cancel: 'გაუქმება', cancelAsk: 'ივენთი გაუქმდეს? ჩაწერილებს შეტყობინება მიუვათ.',
  keep: 'არა, დარჩეს', share: 'გაზიარება', copied: 'ბმული დაკოპირდა', report: 'დარეპორტება', reported: 'გაიგზავნა მოდერაციასთან',
  follow: 'გამოწერა', following: 'გამოწერილია ✓', followHint: 'შემდეგ ივენთზე შეტყობინება მოგივა',
  lectures: (n: number) => `${n} ლექცია`, followers: (n: number) => `${n} გამომწერი`, speaker: 'სპიკერი', cohost: 'თანამოდერატორი', guest: 'სტუმარი', listener: 'მსმენელი',
  duration: 'ხანგრძლივობა', minutes: (n: number) => `${n} წთ`, notStarted: 'არ შედგა', ended: 'დასრულდა', attended: (n: number) => `${n} დაესწრო`,
  myRating: 'შენი შეფასება', rateTitle: 'როგორი იყო ლექცია?', ratePh: 'კომენტარი (სურვილისამებრ)', rateSend: 'შეფასება', rateThanks: 'მადლობა შეფასებისთვის', later: 'მოგვიანებით',
  comments: 'მსმენელების კომენტარები', stars: (n: number) => `${n} ვარსკვლავი`,
  // form
  newTitle: 'ახალი ივენთი', editTitle: 'ივენთის რედაქტირება', cover: 'გარეკანი', upload: 'სურათის ატვირთვა', fTitle: 'სათაური', fTitlePh: 'მაგ. როგორ დავიცვათ ჩვენი უფლებები',
  field: 'სფერო', prof: 'ვინ ხარ (პროფესია)', profPh: 'მაგ. კარდიოლოგი, 8 წლის გამოცდილება', desc: 'აღწერა', descPh: 'რაზე ისაუბრებ და ვისთვისაა საინტერესო',
  date: 'თარიღი', time: 'დრო', hour: 'საათი', minute: 'წუთი', capacity: 'ადგილები', unlimited: 'შეუზღუდავი', save: 'შენახვა', publish: 'ჩანიშვნა', pastTime: 'ეს დრო უკვე გასულია', fillIn: 'შესავსებია',
  youSpeak: 'სპიკერი შენ ხარ', attendance: 'დასწრება', rating: 'შეფასება',
  // room
  minimize: 'ჩაკეცვა', leave: 'გასვლა', end: 'დასრულება', endAsk: 'ლექცია დასრულდეს ყველასთვის?', menu: 'მენიუ', listeners: (n: number) => `${n} მსმენელი`,
  chat: 'ჩატი', questions: 'კითხვები', hall: 'დარბაზი', say: 'დაწერე…', ask: 'დასვი კითხვა…', send: 'გაგზავნა', chatEmpty: 'ჯერ არავის დაუწერია', qEmpty: 'კითხვები ჯერ არ არის', hallEmpty: 'მსმენელები ჯერ არ არიან',
  hand: 'ხელის აწევა', handDown: 'ხელის ჩამოშვება', handPos: (n: number) => `რიგში #${n}`, handsUp: 'აწეული ხელები', accept: 'მიღება', decline: 'უარი', wantsToSpeak: (name: string) => `${name} საუბარს ითხოვს`,
  stepDown: 'მსმენელებში დაბრუნება', mic: 'მიკროფონი', micOn: 'მიკროფონის ჩართვა', micOff: 'მიკროფონის გამორთვა', micTap: 'ჩართე მიკროფონი', hear: 'ხმის ჩართვა', muted: 'დადუმებულია', mutedYou: 'სპიკერმა დაგადუმა', youAreOn: 'სცენაზე ხარ',
  camOn: 'კამერის ჩართვა', camOff: 'კამერის გამორთვა', camFail: 'კამერა ვერ ჩაირთო', videoFull: 'ვიდეოს ადგილები შეივსო — ხმა გესმის', audioOnly: 'მხოლოდ ხმა', showVideo: 'ვიდეოს ჩვენება',
  slides: 'სლაიდები', addSlides: 'სლაიდების დამატება', removeSlide: 'ამ სლაიდის წაშლა', prev: 'წინა', next: 'შემდეგი', uploading: (i: number, n: number) => `იტვირთება ${i}/${n}`,
  pin: 'განცხადების ჩამაგრება', pinPh: 'მაგ. კითხვები ბოლოს', unpin: 'მოხსნა',
  profile: 'პროფილი', toAudience: 'მსმენელებში', mute: 'დადუმება', unmute: 'ხმის დაბრუნება', allowCam: 'კამერაზე მოწვევა', denyCam: 'კამერის ჩამორთმევა', makeCohost: 'თანამოდერატორად', dropCohost: 'თანამოდერატორობის მოხსნა',
  remove: 'გაძევება', ban: 'ამ ივენთიდან დაბლოკვა', del: 'წაშლა', answered: 'პასუხგაცემული', markAnswered: 'პასუხი გაეცა', unmark: 'ისევ ღია', vote: 'მხარდაჭერა',
  removed: 'ივენთიდან გაგაძევეს', banned: 'ამ ივენთიდან დაბლოკილი ხარ', reconnecting: 'კავშირი აღდგება…', speakerAway: 'სპიკერს კავშირი გაუწყდა — ცოტა მოვიცადოთ',
  voiceElsewhere: 'ხმა სხვა ოთახში გადავიდა', voiceBack: 'ივენთის ხმაზე დაბრუნება', p2pNote: 'პირდაპირი კავშირის რეჟიმი: ადგილები შეზღუდულია',
  reaction: 'რეაქცია', more: (n: number) => `+${n}`,
  // banner
  bannerLive: (t: string) => `პირდაპირ: ${t}`, bannerSoon: (n: number) => `${n} ივენთი ჩანიშნულია`,
  fields: { medicine: 'მედიცინა', law: 'სამართალი', tech: 'ტექნოლოგიები', psychology: 'ფსიქოლოგია', business: 'ბიზნესი', art: 'ხელოვნება', science: 'მეცნიერება', philosophy: 'ფილოსოფია', cinema: 'კინო', other: 'სხვა' } as Record<string, string>,
};
export type EventStrings = typeof ka;

const en: EventStrings = {
  ...ka,
  title: 'Events', sub: 'Live lectures and meetups', create: 'Create event', createShort: 'Create', liveNow: 'Live now', upcoming: 'Upcoming', past: 'Past', live: 'Live',
  emptyTitle: 'Nothing planned yet', emptyText: 'Schedule the first lecture: pick a field and a time, and invite listeners.',
  going: "I'll come", goingDone: 'Going ✓', goingCount: n => `${n} going`, seats: (n, c) => `${n}/${c} seats`, full: 'No seats left',
  enter: 'Join', back: 'Return', start: 'Go live', edit: 'Edit', cancel: 'Cancel event', cancelAsk: 'Cancel this event? Everyone signed up is told.', keep: 'Keep it', share: 'Share', copied: 'Link copied', report: 'Report', reported: 'Sent to moderators',
  follow: 'Follow', following: 'Following ✓', followHint: 'You will be told about the next event', lectures: n => `${n} lectures`, followers: n => `${n} followers`, speaker: 'Speaker', cohost: 'Co-host', guest: 'Guest', listener: 'Listener',
  duration: 'Duration', minutes: n => `${n} min`, notStarted: 'Did not happen', ended: 'Ended', attended: n => `${n} attended`, myRating: 'Your rating', rateTitle: 'How was the lecture?', ratePh: 'Comment (optional)', rateSend: 'Rate', rateThanks: 'Thanks for rating', later: 'Later', comments: 'Listeners’ comments', stars: n => `${n} stars`,
  newTitle: 'New event', editTitle: 'Edit event', cover: 'Cover', upload: 'Upload a picture', fTitle: 'Title', fTitlePh: 'e.g. Knowing your rights', field: 'Field', prof: 'Who you are (profession)', profPh: 'e.g. Cardiologist, 8 years', desc: 'Description', descPh: 'What you will talk about and for whom', date: 'Date', time: 'Time', hour: 'Hour', minute: 'Minute', capacity: 'Seats', unlimited: 'Unlimited', save: 'Save', publish: 'Schedule', pastTime: 'That time has passed', fillIn: 'Still needed', youSpeak: 'You are the speaker', attendance: 'Attendance', rating: 'Rating',
  minimize: 'Minimise', leave: 'Leave', end: 'End', endAsk: 'End the lecture for everyone?', menu: 'Menu', listeners: n => `${n} listening`, chat: 'Chat', questions: 'Questions', hall: 'Hall', say: 'Write…', ask: 'Ask a question…', send: 'Send', chatEmpty: 'No messages yet', qEmpty: 'No questions yet', hallEmpty: 'No listeners yet',
  hand: 'Raise hand', handDown: 'Lower hand', handPos: n => `#${n} in line`, handsUp: 'Raised hands', accept: 'Accept', decline: 'No', wantsToSpeak: name => `${name} wants to speak`, stepDown: 'Back to the audience', mic: 'Microphone', micOn: 'Unmute', micOff: 'Mute', micTap: 'Tap to open the mic', hear: 'Tap to hear', muted: 'Muted', mutedYou: 'The speaker muted you', youAreOn: 'You are on stage',
  camOn: 'Turn camera on', camOff: 'Turn camera off', camFail: 'The camera did not start', videoFull: 'No video places left — you can hear', audioOnly: 'Audio only', showVideo: 'Show video', slides: 'Slides', addSlides: 'Add slides', removeSlide: 'Delete this slide', prev: 'Previous', next: 'Next', uploading: (i, n) => `Uploading ${i}/${n}`, pin: 'Pin a note', pinPh: 'e.g. Questions at the end', unpin: 'Unpin',
  profile: 'Profile', toAudience: 'To the audience', mute: 'Mute', unmute: 'Unmute', allowCam: 'Invite to camera', denyCam: 'Take the camera away', makeCohost: 'Make co-host', dropCohost: 'Remove co-host', remove: 'Remove', ban: 'Block from this event', del: 'Delete', answered: 'Answered', markAnswered: 'Mark answered', unmark: 'Reopen', vote: 'Upvote',
  removed: 'You were removed from the event', banned: 'You are blocked from this event', reconnecting: 'Reconnecting…', speakerAway: 'The speaker lost connection — one moment', voiceElsewhere: 'Audio moved to another room', voiceBack: 'Back to the event audio', p2pNote: 'Direct connection mode: places are limited', reaction: 'Reaction',
  bannerLive: t => `Live: ${t}`, bannerSoon: n => `${n} event(s) scheduled`,
  fields: { medicine: 'Medicine', law: 'Law', tech: 'Technology', psychology: 'Psychology', business: 'Business', art: 'Art', science: 'Science', philosophy: 'Philosophy', cinema: 'Cinema', other: 'Other' },
};

const ru: EventStrings = {
  ...ka,
  title: 'События', sub: 'Лекции и встречи вживую', create: 'Создать событие', createShort: 'Создать', liveNow: 'Сейчас в эфире', upcoming: 'Скоро', past: 'Прошедшие', live: 'В эфире',
  emptyTitle: 'Пока ничего не запланировано', emptyText: 'Назначьте первую лекцию: выберите область и время и пригласите слушателей.',
  going: 'Приду', goingDone: 'Приду ✓', goingCount: n => `придут: ${n}`, seats: (n, c) => `${n}/${c} мест`, full: 'Мест нет',
  enter: 'Войти', back: 'Вернуться', start: 'Начать эфир', edit: 'Изменить', cancel: 'Отменить', cancelAsk: 'Отменить событие? Записавшиеся получат уведомление.', keep: 'Оставить', share: 'Поделиться', copied: 'Ссылка скопирована', report: 'Пожаловаться', reported: 'Отправлено модераторам',
  follow: 'Подписаться', following: 'Вы подписаны ✓', followHint: 'Сообщим о следующем событии', lectures: n => `лекций: ${n}`, followers: n => `подписчиков: ${n}`, speaker: 'Спикер', cohost: 'Соведущий', guest: 'Гость', listener: 'Слушатель',
  duration: 'Длительность', minutes: n => `${n} мин`, notStarted: 'Не состоялось', ended: 'Завершено', attended: n => `присутствовали: ${n}`, myRating: 'Ваша оценка', rateTitle: 'Как вам лекция?', ratePh: 'Комментарий (необязательно)', rateSend: 'Оценить', rateThanks: 'Спасибо за оценку', later: 'Позже', comments: 'Комментарии слушателей', stars: n => `звёзд: ${n}`,
  newTitle: 'Новое событие', editTitle: 'Изменить событие', cover: 'Обложка', upload: 'Загрузить картинку', fTitle: 'Название', fTitlePh: 'напр. Знайте свои права', field: 'Область', prof: 'Кто вы (профессия)', profPh: 'напр. кардиолог, 8 лет', desc: 'Описание', descPh: 'О чём и для кого', date: 'Дата', time: 'Время', hour: 'Час', minute: 'Минуты', capacity: 'Места', unlimited: 'Без ограничений', save: 'Сохранить', publish: 'Запланировать', pastTime: 'Это время уже прошло', fillIn: 'Заполните', youSpeak: 'Спикер — вы', attendance: 'Посещаемость', rating: 'Оценка',
  minimize: 'Свернуть', leave: 'Выйти', end: 'Завершить', endAsk: 'Завершить лекцию для всех?', menu: 'Меню', listeners: n => `слушают: ${n}`, chat: 'Чат', questions: 'Вопросы', hall: 'Зал', say: 'Напишите…', ask: 'Задайте вопрос…', send: 'Отправить', chatEmpty: 'Сообщений пока нет', qEmpty: 'Вопросов пока нет', hallEmpty: 'Слушателей пока нет',
  hand: 'Поднять руку', handDown: 'Опустить руку', handPos: n => `в очереди №${n}`, handsUp: 'Поднятые руки', accept: 'Принять', decline: 'Нет', wantsToSpeak: name => `${name} просит слово`, stepDown: 'Вернуться в зал', mic: 'Микрофон', micOn: 'Включить микрофон', micOff: 'Выключить микрофон', micTap: 'Включите микрофон', hear: 'Включить звук', muted: 'Без звука', mutedYou: 'Спикер выключил ваш микрофон', youAreOn: 'Вы на сцене',
  camOn: 'Включить камеру', camOff: 'Выключить камеру', camFail: 'Камера не включилась', videoFull: 'Мест для видео нет — звук слышен', audioOnly: 'Только звук', showVideo: 'Показать видео', slides: 'Слайды', addSlides: 'Добавить слайды', removeSlide: 'Удалить слайд', prev: 'Назад', next: 'Дальше', uploading: (i, n) => `Загрузка ${i}/${n}`, pin: 'Закрепить объявление', pinPh: 'напр. Вопросы в конце', unpin: 'Открепить',
  profile: 'Профиль', toAudience: 'В зал', mute: 'Выключить звук', unmute: 'Вернуть звук', allowCam: 'Пригласить на камеру', denyCam: 'Забрать камеру', makeCohost: 'Сделать соведущим', dropCohost: 'Снять соведущего', remove: 'Удалить', ban: 'Заблокировать здесь', del: 'Удалить', answered: 'Отвечено', markAnswered: 'Отвечено', unmark: 'Открыть снова', vote: 'Поддержать',
  removed: 'Вас удалили из события', banned: 'Вы заблокированы в этом событии', reconnecting: 'Восстанавливаем связь…', speakerAway: 'У спикера пропала связь — минутку', voiceElsewhere: 'Звук ушёл в другую комнату', voiceBack: 'Вернуть звук события', p2pNote: 'Режим прямой связи: мест мало', reaction: 'Реакция',
  bannerLive: t => `В эфире: ${t}`, bannerSoon: n => `Запланировано событий: ${n}`,
  fields: { medicine: 'Медицина', law: 'Право', tech: 'Технологии', psychology: 'Психология', business: 'Бизнес', art: 'Искусство', science: 'Наука', philosophy: 'Философия', cinema: 'Кино', other: 'Другое' },
};

export const EVENT_TEXT = { ka, en, ru };
export function useEventText(): EventStrings { return EVENT_TEXT[useLangStore(s => s.lang)] ?? ka; }
export const eventText = (): EventStrings => EVENT_TEXT[useLangStore.getState().lang] ?? ka;
