import type { ParticleUse } from '../types/index.ts';

interface ParticleRole {
  particle: string;
  why: string;
}

export const PARTICLE_ROLES = {
  'wa-topic': { particle: 'は', why: '{n} là điều đang được nói tới. Phần sau は kể hoặc hỏi thêm về {n}.' },
  'wa-object': { particle: 'は', why: '{n} vốn đi với を, nhưng được đưa lên đầu để nói riêng về nó, nên を đổi thành は.' },
  'wa-contrast': { particle: 'は', why: '{n} được đặt cạnh một thứ khác để thấy hai bên khác nhau, nên dùng は.' },
  'wa-setting': { particle: 'は', why: '{n} là lúc hoặc nơi được nêu ra trước, rồi phần sau mới nói chuyện gì ở đó, nên dùng は.' },
  'ga-exist': { particle: 'が', why: '{v} cho biết có ai hoặc có gì. Người hay vật đó đứng trước が.' },
  'ga-feeling': { particle: 'が', why: '{v} đi với が: thứ được thích, muốn có, hiểu hoặc giỏi đứng trước が.' },
  'ga-ability': { particle: 'が', why: '{v} nói về việc làm được, thấy được hoặc nghe được. Ở câu này, {n} đi với が.' },
  'ga-easy': { particle: 'が', why: '{v} nói việc đó dễ hay khó làm. Thứ được nói đến, ở đây là {n}, đi với が.' },
  'ga-question': { particle: 'が', why: '{n} là từ để hỏi. Từ để hỏi không đi với は, nên ở đây dùng が.' },
  'ga-answer': { particle: 'が', why: '{n} là câu trả lời được chọn ra cho câu hỏi, nên dùng が.' },
  'ga-clause': { particle: 'が', why: 'Phần có {n} và {v} nằm gọn bên trong một câu dài hơn. Trong phần đó, {n} đi với が, không đi với は.' },
  'ga-event': { particle: 'が', why: 'Ai hoặc cái gì {v}? Đó là {n}, nên {n} đi với が.' },
  'ga-part': { particle: 'が', why: '{n} là một phần hoặc một điểm của người, vật đang nói tới. Phần đó đi với が.' },
  'o-object': { particle: 'を', why: '{n} là thứ mà hành động {v} hướng vào, nên đi với を.' },
  'o-path': { particle: 'を', why: '{n} là nơi đi qua khi {v}, nên đi với を.' },
  'o-leave': { particle: 'を', why: '{n} là nơi rời khỏi hoặc thứ bước xuống khi {v}, nên đi với を.' },
  'o-pass': { particle: 'を', why: '{n} là mốc được vượt qua khi {v}, nên đi với を.' },
  'o-causative': { particle: 'を', why: '{n} là người được cho phép hoặc bị bắt {v}. Trong câu này người đó đi với を.' },
  'ni-time': { particle: 'に', why: '{n} là lúc việc đó xảy ra, nên đi với に.' },
  'ni-place': { particle: 'に', why: '{n} là nơi có người hoặc vật ở đó. Với {v}, nơi đó đi với に.' },
  'ni-arrive': { particle: 'に', why: '{n} là nơi đến, nơi vào hoặc thứ bước lên khi {v}, nên đi với に.' },
  'ni-put': { particle: 'に', why: '{n} là chỗ mà thứ gì đó được đặt, gắn hoặc viết vào khi {v}, nên đi với に.' },
  'ni-receiver': { particle: 'に', why: '{n} là người hay vật nhận, hoặc được hướng tới, khi {v}, nên đi với に.' },
  'ni-giver': { particle: 'に', why: '{n} là người đã cho, dạy hoặc giúp. Với {v}, người đó đi với に.' },
  'ni-agent': { particle: 'に', why: 'Trong câu có {v}, người hay vật thật sự làm hành động đó là {n}, nên {n} đi với に.' },
  'ni-change': { particle: 'に', why: '{n} là kết quả của sự thay đổi hoặc lựa chọn. {v} đi với に.' },
  'ni-frequency': { particle: 'に', why: '{n} là khoảng thời gian để đếm số lần, nên đi với に.' },
  'ni-purpose': { particle: 'に', why: '{n} là mục đích của việc {v}, nên đi với に.' },
  'ni-suit': { particle: 'に', why: '{v} ở đây nghĩa là hợp để làm gì đó. Việc đó, ở đây là {n}, đi với に.' },
  'ni-fixed': { particle: 'に', why: '{v} đi với に: người hoặc vật liên quan, ở đây là {n}, đứng trước に.' },
  'ni-set': { particle: 'に', why: '{n}に và {v} đi liền thành một cụm cố định, nên nhớ cả cụm.' },
  'de-place': { particle: 'で', why: '{n} là nơi diễn ra việc {v}, nên đi với で.' },
  'de-means': { particle: 'で', why: '{n} là phương tiện, dụng cụ hoặc cách dùng để {v}, nên đi với で.' },
  'de-language': { particle: 'で', why: '{n} là thứ tiếng dùng để nói ra, nên đi với で.' },
  'de-reason': { particle: 'で', why: '{n} là nguyên nhân dẫn đến {v}, nên đi với で.' },
  'de-scope': { particle: 'で', why: '{n} là nhóm hoặc khu vực được đem ra để chọn hay so sánh, nên đi với で.' },
  'de-self': { particle: 'で', why: '{n}で nghĩa là tự mình, không nhờ ai, khi {v}.' },
  'de-amount': { particle: 'で', why: 'で đặt sau {n} cho biết {v} với chừng đó người, tiền hoặc thời gian.' },
  'e-direction': { particle: 'へ', why: '{n} là nơi hướng tới khi {v}, nên đi với へ.' },
  'to-and': { particle: 'と', why: 'と nối hai danh từ, nghĩa là "và". Ở đây {n} được nối với danh từ đứng sau.' },
  'to-with': { particle: 'と', why: '{n} là người cùng {v}, nên đi với と.' },
  'to-quote': { particle: 'と', why: '{n} là lời nói, tên hoặc nội dung được nhắc lại. Với {v}, phần đó đi với と.' },
  'to-compare': { particle: 'と', why: '{n} là một trong hai thứ được đem ra so sánh. Mỗi thứ đi với と.' },
  'mo-also': { particle: 'も', why: '{n} cũng giống người hoặc vật vừa nhắc tới, nên dùng も, nghĩa là "cũng".' },
  'mo-none': { particle: 'も', why: '{n} đi với も và câu phủ định thì có nghĩa là hoàn toàn không: không ai, không gì, không đâu, không lần nào.' },
  'mo-emphasis': { particle: 'も', why: '{n} đi với も để nhấn mạnh là nhiều hoặc lúc nào cũng vậy.' },
  'kara-start': { particle: 'から', why: '{n} là lúc hoặc nơi bắt đầu, nên đi với から.' },
  'kara-source': { particle: 'から', why: '{n} là người hoặc nơi mà thứ gì đó đến từ đó, nên đi với から.' },
  'made-end': { particle: 'まで', why: '{n} là lúc hoặc nơi kết thúc, nên đi với まで.' },
  'no-noun': { particle: 'の', why: '{n} nói rõ thêm cho danh từ đứng sau: của ai, thuộc nơi nào, về việc gì. Hai danh từ nối bằng の.' },
  'no-link': { particle: 'の', why: 'Danh từ đứng trước {v} thì nối bằng の, ở đây là {n}.' },
  'no-place': { particle: 'の', why: 'Nói trên, dưới, trước, sau, trong của cái gì thì đặt cái đó trước の, ở đây là {n}.' },
  'no-clause': { particle: 'の', why: '{n} là người hay vật làm chủ của {v}, trong phần nói rõ thêm cho danh từ đứng sau. Ở đó が có thể đổi thành の.' },
  'ya-list': { particle: 'や', why: 'や kể ra vài thứ làm ví dụ, còn những thứ khác nữa. Ở đây {n} là một thứ trong số đó.' },
} as const satisfies Record<string, ParticleRole>;

export type ParticleRoleId = keyof typeof PARTICLE_ROLES;

export const PARTICLE_USE: Record<string, string> = {
  は: 'は đi sau điều đang được nói tới.',
  が: 'が đi sau người, vật làm chủ của việc xảy ra, hoặc thứ mình có, thích, hiểu.',
  を: 'を đi sau thứ mà hành động hướng vào, hoặc nơi đi qua, rời khỏi.',
  に: 'に đi sau giờ giấc, nơi có người hay vật, nơi đến, hoặc người nhận.',
  で: 'で đi sau nơi diễn ra hành động, phương tiện, hoặc nguyên nhân.',
  へ: 'へ đi sau nơi hướng tới, dùng với 行[い]きます, 来[き]ます, 帰[かえ]ります.',
  と: 'と đi sau người cùng làm, hoặc nối hai danh từ với nghĩa "và".',
  も: 'も nghĩa là "cũng", hoặc đi với 何[なに], 誰[だれ], どこ trong câu phủ định.',
  から: 'から đi sau lúc hoặc nơi bắt đầu.',
  まで: 'まで đi sau lúc hoặc nơi kết thúc.',
  の: 'の nối hai danh từ, danh từ trước nói rõ thêm cho danh từ sau.',
  や: 'や kể ra vài danh từ làm ví dụ.',
};

export function particleWhy(use: ParticleUse): string {
  return PARTICLE_ROLES[use.role].why.replaceAll('{n}', use.noun).replaceAll('{v}', use.predicate ?? '');
}
