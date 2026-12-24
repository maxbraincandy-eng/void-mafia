/** One line for every moment: what YOU should do now. Pure — the screen only prints it. */
import type { AgState } from '@/types/ag';

export function nowLine(room: AgState): string {
  const me = room.me, id = room.myUserId;
  const watching = !me.playing;
  const lord = me.role === 'lord';
  const mine = me.estate === null ? undefined : room.estates.find(e => e.id === me.estate);
  const name = (u: string) => room.players.find(p => p.userId === u)?.nickname ?? '?';
  const wait = 'დაელოდე სხვებს';
  const watch = '👀 უყურე და უსმინე';
  switch (room.phase) {
    case 'roles': return watching ? watch : me.ready ? wait : 'წაიკითხე შენი როლი და დააჭირე „მზად ვარ“';
    case 'pitch': case 'bid': {
      const a = room.auction;
      if (!a?.lot) return watch;
      if (a.lot === id) return '🎙 ილაპარაკე! თავი შეაქე, რომ კარგად გაგყიდონ';
      if (lord && mine) return !mine.room ? 'მამული სავსეა — უყურე' : a.bidder === mine.id ? 'ფასი შენია — დაელოდე' : a.passed ? 'უარი თქვი — დაელოდე' : '💰 მოუსმინე და შესთავაზე ფასი (ან თქვი უარი)';
      return watching ? watch : mine ? 'შენ უკვე გაყიდული ხარ — უსმინე სხვებს' : 'მოუსმინე — შენი ჯერი მალე მოვა';
    }
    case 'sold': return '👀 ნახე, ვინ ვის ერგო';
    case 'assign': return lord ? (mine?.foreman ? wait : '⭐ აირჩიე ბრიგადირი — შეეხე გლეხს') : watching ? watch : 'წაიკითხე ბატონის ახირება და შენი დავალება';
    case 'ready': return lord ? 'მოემზადე: ჩაძინებულს დაუძახებ' : watching ? watch : 'მოემზადე შრომისთვის!';
    case 'work': {
      if (watching) return watch;
      if (lord) {
        const sleeper = mine?.peasants.find(p => room.players.find(q => q.userId === p)?.dozing);
        return sleeper ? `😴 ${name(sleeper)}-ს სძინავს — დაუძახე!` : room.estates.length > 1 ? '👁 აკვირდი შენებს და მეტოქეს ხრიკი მოუწყვე' : '👁 აკვირდი შენს გლეხებს';
      }
      if (me.work?.dozing) return '💤 ჩაგეძინა — სთხოვე ბატონს, დაგიძახოს!';
      if (me.work?.trick?.kind === 'goat') return '🐐 გააგდე თხა!';
      return room.work === 'milk' ? '🥛 დააჭირე ძროხას — წყნარად, თანაბრად' : room.work === 'hoe' ? '⛏ დაჰკარი, როცა გორახი რგოლშია' : '🍇 მოკრიფე მხოლოდ მწიფე მტევნები';
    }
    case 'event': {
      if (watching) return watch;
      const k = room.event?.kind;
      return k === 'king' ? (room.event!.bowed ? wait : '👑 მეფეს რომ დაინახავ — თავი დახარე!') : k === 'hail' ? '🌨 ურტყი ღილაკს: გადააფარე მოსავალს!' : k === 'fox' ? '🦊 შეეხე მელას!' : '🔥 ურტყი ღილაკს: ასხი წყალი!';
    }
    case 'aftermath': return '👀 ნახე, რით დამთავრდა';
    case 'share': return me.role === 'peasant' ? (me.share === null ? '🎒 გადაწყვიტე: ჩააბარებ თუ დამალავ?' : 'გადაწყვეტილია — დაელოდე') : lord ? 'დაელოდე ბეღლის ჯამს' : watch;
    case 'report':
      if (lord) {
        if (me.searched || me.trusted) return wait;
        return me.bribes.some(b => b.status === 'offer') ? '🤫 ქრთამს გთავაზობენ — იღებ?' : '🔍 გაჩხრიკე ერთი ტომარა, ან ენდე ყველას';
      }
      return watching ? watch : '🎙 უთხარი ბატონს ხმამაღლა, რამდენი მოაგროვე';
    case 'penalty': {
      const p = room.penalty;
      if (!p) return watch;
      if (p.lord === id) return p.chosen ? '🎙 შეასრულე ხმამაღლა!' : 'გლეხი გამოწვევას გირჩევს…';
      if (p.peasant === id) return p.chosen ? 'უსმინე და დააჭირე „შესრულდა“' : '☝️ აირჩიე გამოწვევა ბატონისთვის';
      return '👂 უსმინე ბატონს';
    }
    case 'revolt': return me.revolt ? (me.revolt.vote === null ? '🔥 ფარულად მიეცი ხმა: ვაჯანყდეთ?' : wait) : lord ? 'გლეხები ჩურჩულებენ… დაელოდე' : watch;
    case 'swap':
      if (mine?.swapped) return lord ? '🔄 შენ გლეხი ხარ — შეასრულე გამოწვევა!' : '🔄 შენ ბატონი ხარ — აირჩიე გამოწვევა და დაუძახე!';
      return watch;
    case 'intro': return room.stage?.speakers.includes(id) ? '🎤 მოემზადე — სცენაზე გამოხვალ!' : watch;
    case 'speak': return room.stage?.speaker === id ? '🎙 შენი ჯერია — ილაპარაკე!' : '👂 უსმინე გამომსვლელს';
    case 'vote': return !room.stage?.canVoteFor.length ? 'სხვები აძლევენ ხმას' : room.stage.myVote === null ? '👆 მიეცი ხმა!' : wait;
    case 'verdict': return '👀 ნახე სოფლის განაჩენი';
    case 'season': return watching ? watch : me.ready ? wait : 'ნახე შეჯამება და დააჭირე „მზად ვარ“';
    case 'seal': return lord ? (me.sealed === null ? '🔏 აირჩიე გლეხი ბეჭდისთვის — ან არავინ' : wait) : 'თავადები ფიქრობენ — დაელოდე';
    case 'thanks': return room.thanks?.who === id ? '🙇 თქვი: „მადლობა, ბატონო!“' : '👂 მადლობის სიტყვას უსმინე';
    default: return watch;
  }
}
