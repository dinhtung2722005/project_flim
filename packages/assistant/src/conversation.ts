import { normalized } from "./search";

// Match complete social utterances only: "Tìm phim Hello"/quoted titles stay searches.
export function conversationTopic(message: string): string | undefined {
  if (/["“”]/.test(message)) return undefined;
  const q = normalized(message)
    .replace(/\b(?:nhe|nha|a|nhi|voi|please)$/, "")
    .trim();
  if (
    /^(?:hi|hello|hey|alo|chao|xin chao)(?: (?:ban|bot|chatbot|tro ly|pj flim|cac ban))?$/.test(
      q,
    )
  )
    return "chat-greeting";
  if (
    /^(?:cam on|cam on ban|cam on bot|cam on tro ly|xin cam on|thank you|thanks|thank you very much|ok cam on|oke cam on|ok thanks)$/.test(
      q,
    )
  )
    return "chat-thanks";
  if (/^(?:tam biet|chao tam biet|hen gap lai|bye|bye bye|goodbye)$/.test(q))
    return "chat-goodbye";
  if (
    /^(?:ban la ai|ban la gi|ban ten (?:la )?gi|gioi thieu ban than|ban (?:co the )?(?:lam|giup)(?: duoc)? (?:nhung )?gi|ban co chuc nang gi|chatbot (?:lam duoc gi|co the lam gi)|tro ly (?:lam duoc gi|co the lam gi)|what can you do|who are you)$/.test(
      q,
    )
  )
    return "chat-capabilities";
  return undefined;
}

// Strip courtesy only before a clear request. Bare movie titles are left intact.
export function stripConversationPrefix(message: string): string {
  const q = normalized(message);
  return q.replace(
    /^(?:(?:hi|hello|hey|alo|xin chao|chao)(?: ban| bot| tro ly)?|cam on(?: ban)?)\s+(?=(?:tim phim|tim cho toi|toi muon|co phim nao|goi y phim|de xuat phim|liet ke|diem|review|phim nay|phim thu|chi lay|lam sao|cach )\b)/,
    "",
  );
}
