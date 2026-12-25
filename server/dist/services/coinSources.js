export const COIN_LABELS = {
    ny: 'საახალწლო კალენდარი',
    level: 'ლეველის ჯილდო',
    seal: 'არისტოკრატის ბეჭედი',
    daily: 'ყოველდღიური საჩუქარი',
    invite: 'მოწვევის ბონუსი',
    admin: 'ადმინის გაცემა',
    purchase: 'ნაყიდი ქოინები',
    profile: 'პროფილის შევსების ბონუსი',
    weekly: 'კვირის ლიდერბორდი',
    king: 'თამაშების მეფე',
    clan: 'კლანების ლიგა',
    logic_exam: 'ლოგიკის გამოცდა',
    logic: 'ლოგიკის აკადემია',
    candy: 'კანფეტის გადაცვლა',
    candy_season: 'ტკბილეულის სეზონის პრიზი',
    other: 'სხვა (აღწერის გარეშე)',
    live_in: 'ეთერის საჩუქრები (გადაცემა)',
    refund: 'დაბრუნება',
    gift: 'საჩუქრები',
    shop: 'მაღაზია',
    perk: 'უპირატესობები',
    merge: 'Merge Evolution',
    spent_other: 'სხვა ხარჯი',
    removed: 'ადმინმა ჩამოაჭრა',
};
export function classifyCoin(r) {
    const out = (source, flow) => ({ source, flow, label: COIN_LABELS[source] });
    const d = r.description;
    if (r.amount < 0) {
        if (r.admin)
            return out('removed', 'removed');
        if (r.type === 'gift_sent')
            return out('gift', 'spent');
        if (d.startsWith('Purchased cosmetic'))
            return out('shop', 'spent');
        if (d.startsWith('Perk:'))
            return out('perk', 'spent');
        if (d.startsWith('Merge Evolution'))
            return out('merge', 'spent');
        return out('spent_other', 'spent');
    }
    // first, whatever was typed as the reason
    if (r.admin)
        return out('admin', 'made');
    if (r.type === 'refund')
        return out('refund', 'back');
    if (r.type === 'gift_received')
        return out('live_in', 'transfer');
    if (r.id.startsWith('ag_seal_'))
        return out('seal', 'made');
    if (r.id.startsWith('lvl_'))
        return out('level', 'made');
    if (r.id.startsWith('nyc_'))
        return out('ny', 'made');
    if (r.type === 'daily_reward')
        return out('daily', 'made');
    const by = [
        ['Referral bonus', 'invite'], ['Purchase ', 'purchase'], ['Profile completion bonus', 'profile'],
        ['Weekly leaderboard', 'weekly'], ['King of Games', 'king'], ['Clan League', 'clan'],
        ['ლოგიკის გამოცდა', 'logic_exam'], ['ლოგიკის აკადემია', 'logic'],
        ['ტკბილეული თუ ხრიკი — კანფეტის', 'candy'], ['ტკბილეული თუ ხრიკი — სეზონის', 'candy_season'],
    ];
    for (const [start, source] of by)
        if (d.startsWith(start))
            return out(source, 'made');
    return out('other', 'made');
}
//# sourceMappingURL=coinSources.js.map