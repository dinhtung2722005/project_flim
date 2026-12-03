"""Bounded conversation references; no account/history text or external calls."""
import re,unicodedata

def normalized(value):
    return "".join(c for c in unicodedata.normalize("NFD",value.lower().replace("đ","d")) if unicodedata.category(c)!="Mn")

def conversation_route(message,context_title_id=None,candidate_ids=()):
    q=normalized(message)
    similar=bool(re.search(r"\b(tuong tu|giong phim|giong nhu phim|cung the loai)\b",q))
    reference=bool(re.search(r"\b(phim nay|phim do|bo nay|bo do|phim vua|phim da chon)\b",q))
    explicit_search=bool(re.match(r"\s*(tim(?: cho toi)?(?: phim)?|toi muon (?:tim|xem)|co phim nao|goi y phim|de xuat phim)\b",q))
    ordinal_cue=bool(re.search(r"\b(?:phim|lua chon|cai)\s+(?:thu|so|dau|cuoi)\b",q))
    if explicit_search and not reference and not similar and not ordinal_cue:
        return {"route":"SEARCH","contextTitleId":None,"clarify":False}
    match=re.search(r"\b(?:phim|lua chon|cai)\s+(?:(?:thu|so)\s+(nhat|mot|hai|ba|tu|bon|nam|sau|bay|tam|chin|muoi|[0-9]\d?)|(dau tien|dau|cuoi cung|cuoi)|([0-9]\d?))\b",q)
    index=None
    if match:
        token=next(g for g in match.groups() if g is not None)
        index={"dau tien":0,"dau":0,"nhat":0,"mot":0,"hai":1,"ba":2,"tu":3,"bon":3,"nam":4,"sau":5,"bay":6,"tam":7,"chin":8,"muoi":9,
               "cuoi cung":len(candidate_ids)-1,"cuoi":len(candidate_ids)-1}.get(token)
        if index is None:index=int(token)-1
        reference=True
    new_search=bool(re.match(r"\s*(tim(?: cho toi)?(?: phim)?|toi muon (?:tim|xem)|co phim nao|goi y phim|de xuat phim)\b",q)) and not reference and not similar
    if new_search:return {"route":"SEARCH","contextTitleId":None,"clarify":False}
    context=context_title_id
    if index is not None:
        if not 0<=index<len(candidate_ids):
            return {"route":"CLARIFY","contextTitleId":None,"clarify":True}
        context=candidate_ids[index]
    if not context and len(candidate_ids)>1 and (reference or similar):
        return {"route":"CLARIFY","contextTitleId":None,"clarify":True}
    if not context:
        return {"route":"CLARIFY" if reference or similar else "SEARCH","contextTitleId":None,"clarify":reference or similar}
    if not reference and not similar:
        rest=re.sub(r"\b(dien vien|dao dien|bien kich|noi dung|the loai|gioi thieu|san xuat|nam nao|bao nhieu|thoi luong|metacritic|metascore|imdb|review|danh gia|nhan xet|diem so|diem|cho toi|cho biet|toi muon biet|lam on|biet|la ai|la gi|the nao|cua|phim|va|co|may|tap|mua|nam|nao)\b"," ",q)
        if re.sub(r"[^a-z0-9]","",rest):
            return {"route":"SEARCH","contextTitleId":None,"clarify":False}
    if similar:route="SIMILAR"
    elif any(t in q for t in ("imdb","metacritic","metascore","review","danh gia","diem","nhan xet")):route="FEEDBACK"
    elif any(t in q for t in ("doi chat luong","do phan giai","dang nhap","dang ky","mat khau","cach luu","bao loi","video loi")):route="SEARCH"
    elif any(t in q for t in ("tap","mua","episode","season","thoi luong","bao nhieu phut","duration")):route="EPISODES"
    else:route="DETAILS"
    return {"route":route,"contextTitleId":context,"clarify":False}

def browse_search(message,filters,limit):
    """Prepare only unambiguous browse requests; leave named/semantic queries to Qwen."""
    q=normalized(message)
    if not re.search(r"\b(co phim nao|liet ke|danh sach phim|phim trong kho)\b",q):return None
    args=dict(filters)
    if "phim bo" in q:args.setdefault("kind","SERIES")
    if "phim le" in q:args.setdefault("kind","MOVIE")
    years=re.findall(r"\b(18\d\d|19\d\d|20\d\d|21\d\d|2200)\b",q)
    if len(years)==1:args.setdefault("year",int(years[0]))
    q=re.sub(r"\b(18\d\d|19\d\d|20\d\d|21\d\d|2200)\b"," ",q)
    q=re.sub(r"\b(phim bo|phim le|toi da|dang xem duoc|co video|co phim nao|danh sach phim|liet ke|trong kho|nam phat hanh|phat hanh|cac|nhung|phim|nam|cho toi|giup toi|chi|hien tai|tren website|tren web|khong|voi|la|co|duoc|xem|nao)\b"," ",q)
    if re.sub(r"[^a-z]","",q):return None
    return {"query":"","limit":limit,**args}

def named_search(message,filters,limit):
    """Recognize explicit title/metadata keyword searches without inventing a filter."""
    q=normalized(message)
    match=re.match(r"\s*(?:tim(?: cho toi)? phim|toi muon (?:tim|xem) phim)\s+(.+)",q)
    if not match or re.search(r"\b(imdb|metacritic|metascore|review|danh gia|nhan xet|diem)\b",q):return None
    text=match.group(1)
    args=dict(filters)
    for prefix,kind in (("bo ","SERIES"),("le ","MOVIE")):
        if text.startswith(prefix):
            args.setdefault("kind",kind)
            text=text[len(prefix):]
            break
    years=re.findall(r"\bnam\s+(18\d\d|19\d\d|20\d\d|21\d\d|2200)\b",text)
    if len(years)==1:
        args.setdefault("year",int(years[0]))
        text=re.sub(r"\bnam\s+"+years[0]+r"\b"," ",text)
    text=re.sub(r"[^\w\s-]"," ",text)
    text=re.sub(r"\s+"," ",text).strip()
    return {"query":text[:300],"limit":limit,**args}
