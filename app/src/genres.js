// ======================= Genere dei brani =======================
// Vega vuole la libreria divisa in pochi generi da serata, su una chiavetta sola o su tutte insieme. Il genere scritto nei file quasi mai basta
// (sulle sue chiavette è vuoto o "Music"), quindi si guarda, nell'ordine:
//   1. quello che ha scelto il DJ trascinando il brano su un genere   2. una playlist o cartella House o Techno (es. Clubhouse, Housework)
//   3. il genere scritto nel file   4. il titolo (remix house, funk brasiliano…)   5. chi lo canta   6. le altre playlist e cartelle
//   7. chi canta insieme a lui negli altri brani della libreria   8. il ritmo, solo come ultima scelta (est = stimato)
// of(t) dà { id, est } oppure null; fam(t) dà 'rap', 'reggaeton' o '' all'Automix e NON guarda il ritmo, che è proprio quello che l'Automix chiede.
const Genres = {
  LIST: [['reggaeton', 'Reggaeton'], ['dembow', 'Dembow'], ['funk', 'Funk brasiliano'], ['trapita', 'Trap italiana'], ['trapusa', 'Trap americana'], ['techno', 'Techno'], ['house', 'House'], ['altro', 'Altri']],
  name(id) { const g = this.LIST.find((x) => x[0] === id); return g ? g[1] : ''; },
  JUNK: /^(music|musica|musik|genre|genere|vari|various|misc|other|unknown|sconosciuto|none|default|youtube|soundcloud)$/,

  // ---------- chi canta cosa ----------
  WHO: {
    trapita: `sferaebbasta,gue,guepequeno,paky,pakyglory,artie5ive,shiva,rondodasosa,geolier,lazza,marracash,tedua,capoplaza,babygang,simbalarue,kidyugi,nerissimaserpe,papav,tonyboy,tonyeffe,sidebaby,sideb,wayne santana,pyrex,darkpologang,darkside,drefgold,villabanks,anna,annapepe,nikysavage,neimaezza,rkomi,ernia,fabrifibra,noyznarcos,salmo,nightskinny,luche,gallagher,traffik,gallaghertraffik,sayf,thasupreme,thasup,vybes,madame,emiskilla,jakelafuria,clubdogo,izi,ghali,mambolosco,boro,borobrogue,rhove,flacog,dagoodyl,lubi,bellofigo,bellofiga,glocky,18k,ava,ty1,charliecharles,avaava,sacky,kiid,chadia,chadiarodriguez,elettralamborghini,rosachemical,fsksatellite,achillelauro,speranza,massimopericolo,vaz te,vazte,elea,ele a,shablo,drillionaire,greg willen,gregwillen,sadturs,macello,linch,astro,astroozs,nko,thery,promessa,tezzus,nobdy,slings,ftkings,lowred,zefe,niko pandetta,nikopandetta,enzo dong,enzodong,nto,ntò,lele blade,leleblade,vale lambo,valelambo,coco,mvkillsz,mv killa,mvkilla,yung snapp,yungsnapp,plugspeppe,franco ricciardi,samurai jay,samuraijay,clementino,rocco hunt,roccohunt,gemitaiz,madman,nitro,mostro,briga,coez,frah quintale,frahquintale,carl brave,carlbrave,franco126,ketama126,ugo borghetti,ugoborghetti,pretty solero,prettysolero,tony2milli,loamilano,lamilano,mecna,ghemon,nayt,vegas jones,vegasjones,lortex,random,random rapper,mike highsnob,maruego,laioung,bresh,disme,mace,estremo,olly,olliejaccetti,bnkr44,nashley,junior cally,juniorcally,gionnyscandal,fred de palma dj,moreno,shade,axos,rasty kilo,rastykilo,noyz,gast,quentin40,gemello,plant,plaza,digital astro,young signorino,youngsignorino,jamil,j lord,jlord,philip,geeno,gente,kaprio,diss gacha,dissgacha,digitalastro,fishball,taxi b,taxib,low kidd,lowkidd,tha supreme,centomilacarie,tredici pietro,tredicipietro,bigmama,big mama,rose villain,rosevillain,beba,priestess,doll kill,myss keta,mysskaeta,nicola siciliano,nicolasiciliano,sosmula,medy,kappa_o,kappa o,aleandro,keta,seven 7oo,seven7oo,neima,escomar,vettosi,fre3zy,touche,touché,melons,tancredi,random milano,lil jolie,niko b,nikob,okgiorgio,sick luke,sickluke,mido,yd frost,ydfrost,ydteddy,flossydraco,youngmadz,083chee,kid lost,sapobully,valepain,vale pain,ivan granatino,lda,rrari dal tacco,rraridaltacco,rizzo,tradez,20100zone,seventeen seven,bobby joel,succo,khodi,neza,flatpearl,micro,fernandezz,yungpips,xiyo,benzino,dowsa,pepp j one,emis,el matador,elmatador,guesan,mdm,maskerada,silent bob,silentbob,big fish,bigfish,don joe,donjoe,mondo marcio,inoki,bassi maestro,caparezza,articolo 31,articolo31,jax,cosang,co sang,lil busso,slait,andry the hitmaker,andrythehitmaker,faneto,brando luis,brandoluis,giovane drago,giovanedrago,waze rrx,wazerrx`,
    trapusa: `travisscott,future,gunna,youngthug,lilbaby,21savage,playboicarti,kencarson,destroylonely,nettspend,osamason,yeat,kendricklamar,migos,offset,quavo,takeoff,metroboomin,latto,sexyyred,cardib,megantheestallion,glorilla,centralcee,dababy,popsmoke,50cent,eminem,asaprocky,asapferg,asapmob,fettywap,chiefkeef,juicewrld,lildurk,kodakblack,drake,liluzivert,dontoliver,lilyachty,offsetyrn,moneybaggyo,polo g,polog,rodwave,youngboyneverbrokeagain,nbayoungboy,nlechoppa,kingvon,lil tjay,liltjay,fivio foreign,fivioforeign,sheff g,sheffg,trippieredd,lilskies,lilpump,smokepurpp,skimasktheslumpgod,xxxtentacion,ynwmelly,richthekid,richtherapper,famousdex,wizkhalifa,juicyj,threesixmafia,yg,mustard,djmustard,tygaa,tyga,tydollasign,chrisbrown,nickiminaj,lilwayne,kanyewest,ye,kidcudi,jayz,rickross,meekmill,djkhaled,djdrama,djesco,mikewillmadeit,murdabeatz,wheezy,southside,808mafia,zaytoven,guccimane,2chainz,waka flocka flame,wakaflockaflame,youngjeezy,jeezy,ti,ludacris,jcole,tylerthecreator,tyler,earlsweatshirt,schoolboyq,jayrock,absoul,babykeem,isaiahrashad,joeybadass,actionbronson,macmiller,logic,postmalone,russ,jackharlow,liltecca,iann dior,24kgoldn,roddyricch,blocboyjb,blueface,saweetie,citygirls,yungmiami,jt,flomilli,icespice,cashcobain,bossmandlow,realbostonrichey,rob49,estgee,42dugg,babyface ray,babyfaceray,veeze,babytron,icewearvezzo,sadababy,teegrizzley,bigsean,dannybrown,keyglock,youngdolph,papershue,pooh shiesty,poohshiesty,bigscarr,duke deuce,dukedeuce,nav,theweeknd,partynextdoor,brysontiller,6lack,tory lanez,torylanez,roywoods,bhadbhabie,lil nas x,lilnasx,rae sremmurd,raesremmurd,swaelee,slimjxmmi,ohgeesy,shorelinemafia,fenixflexin,daboii,slimmyb,sobrbe,desiigner,designer,bobbyshmurda,rowdyrebel,asianndoll,lilmosey,ugly god,uglygod,comethazine,sahbabii,yungkayo,lilgotit,lilkeed,unotheactivist,thouxanbanfauni,youngnudy,pierrebourne,sofaygo,summrs,autumn,kankan,izaya tiji,xaviersobased,che,ohsxnta,fakemink,bleood,nemzzz,skepta,stormzy,dave,ajtracey,digdat,headieone,unknownt,slowthai,jhus,tiongwayne,russmillions,arrdee,aitch,digga d,diggad,clavish,k trap,ktrap,youngadz,dblockeurope,bigsmoke,jackboys,cactusjack,sheckwes,chasebcrew,chaseb,smokeyskies,ninevicious,lilunky,lito the plug,litotheplug,biggsmoney,1900rugrat,plaqueboymax,plaqueboymaxx,ksi,2hollis,skaiwater,lazer dim 700,lazerdim700,jace,jaceyy,twoske,haitibabii,normani,doeboy,rednekktrey,kuttemreese,bigxthaplug,bigx,shaboozey,hurricanewisdom,ravenmiyagi,mariahthescientist,sza,snoopdogg,drdre,2pac,tupac,notoriousbig,thenotoriousbig,nas,dmx,busta rhymes,bustarhymes,missyelliott,nelly,jarule,fatjoe,thegame,mobbdeep,wutangclan,outkast,florida,florida georgia,akon,tpain,soulja boy,souljaboy,lil jon,liljon,youngmoney,youngstonerlife,ysl,actavis,ymw melly,duwapkaine,riddie,yungbooke,dee watkins,kaycyy,houston`,
    reggaeton: `badbunny,daddyyankee,karolg,jbalvin,maluma,ozuna,anuelaa,anuel,rauwalejandro,feid,ferxxo,myketowers,nickyjam,wisin,yandel,wisinyandel,donomar,farruko,sech,beckyg,nattinatasha,arcangel,delaghetto,jhayco,jhaycortez,lunay,mora,quevedo,ryancastro,blessd,blssd,planb,zionlennox,zion,lennox,tegocalderon,ivyqueen,omarcourtz,youngmiko,yanglvcas,ynglvcas,kaydycain,yungbeef,saiko,badgyal,niogarcia,caspermagico,manuelturizo,lennytavarez,justinquiles,dalex,crismj,floyymenor,jereklein,rvssian,hectorelfather,hectoreelfather,rosalia,rubyrose latin,cnco,dimelo flow,dimeloflow,tainy,bizarrap,duki,nickinicole,emilia,emiliamernes,mariabecerra,tini,trueno,khea,ecko,cazzu,bryantmyers,eladiocarrion,noriel,almighty,darell,brytiago,alexrose,rafapabon,luar la l,luarlal,hades66,yovngchimi,ankhal,dei v,deiv,clarent,kapo,ovy on the drums,ovyonthedrums,piso21,reykon,kevinroldan,danny ocean,dannyocean,paloma mami,palomamami,pailita,marcianeke,standly,katteyes,polimawestcoast,cris mj,juliano sosa,jordan23,jairovera,lit killah,litkillah,callejeroflow,elboni,chencho corleone,chenchocorleone,tito el bambino,titoelbambino,baby rasta,babyrasta,alexis y fido,alexisyfido,alexisfido,rkm kenyt,rakimkeny,jowell randy,jowellrandy,nengoflow,ñengoflow,cosculluela,trebolclan,calle13,residente,luisfonsi,sebastianyatra,camilo,greeicy,mikebahia,lali,anitta latina,natanael,prince royce,princeroyce,lagata,beéle,beele,ela taubert,westcol,pirlo,dfzm,nsqk,cruzcafune,quevedopd,juseph,lucho rk,luchork,abhir hathi,omarmontes,rvfv,ptazeta,lolaindigo,aitana,danny romero,dannyromero,kiddkeo,morad,beny jr,benyjr,vainy,faunamusic,youngjordanlatin,fred de palma,freddepalma,sevillano`,
    dembow: `elalfa,eljefe,tokischa,rochy rd,rochyrd,chimbala,bulova,kiko el crazy,kikoelcrazy,elcherryscom,el cherry scom,yomel el meloso,yomelelmeloso,laperversa,la perversa,haraca kiko,haracakiko,quimico ultra mega,quimicoultramega,mozart la para,mozartlapara,lirico en la casa,liricoenlacasa,liro shaq,liroshaq,shelow shaq,shelowshaq,ceky viciny,cekyviciny,donmiguelo,don miguelo,secreto el famoso biberon,secretoelfamosobiberon,black point,blackpoint,la insuperable,lainsuperable,angel dior,angeldior,flow28,flow 28,dowba montana,dowbamontana,axelrulay,braulio fogon,brauliofogon,leo rd,leord,onguito wa,onguitowa,donaty,treintisiete,ele a el dominio dembow,jey one,jeyone,la ross maria,larossmaria,el fecho rd,elfechord,young gatillo,crazy design,crazydesign,elegante flow,el fother,elfother,yailin la mas viral,yailinlamasviral,yailin,amenazzy,nfasis,papi trujillo,papitrujillo`,
    funk: `anitta,ludmilla,livinho,mcryansp,mckevinho,kevinho,kevinochris,mcpedrinho,mcfioti,mchariel,mcig,mcpaiva,mcdaniel,mcdon juan,mccabelinho,mcpozedorodo,pozedorodo,mctato,mcgw,mclan,mcwm,mcpozedo,mcbin laden,mcbinladen,bin laden,dennis,dennisdj,dj dennis,pedrosampaio,kondzilla,gordinhobolado,gmineiro,djwnzl,conexaodofunk,djoreia,caiovieira,djduarte,djmortari,djarana,djguuga,djgbr,djblakes,djblyatman br,djtopo,fluxosmedia,cacauchuu,theuzzl,gpdazl,ygorbueno,zago,morenin,tchouzen,djtchouzen,petenaporta,penaporta,coraldasquebradas,luisasonza,gloriagroove,pabllovittar,pablovittar,teto brasil,djayvmc,djyago,djglenner,ennyp,djgu,joaoquiks,djholanda,heitorferradura,djfkuesperanca,jeanrio,dj yuri pedrada,ttoken,tropkillaz,bonde do tigrao,bondedotigrao,brisaestrela,dj mandrake,djmandrake,dfideliz,triz,meno k,menok,slowed baile,ecologyk`,
    house: `anotr,armandvanhelden,bendelay,prospa,rampa,samm,keinemusik,blackcoffee,adamport,and me,adriatique,fisher,johnsummit,chrislake,jamesHype,jameshype,discolines,domdolla,mauP,maup,vintageculture,cloonee,gordo,solardo,pawsa,michaelbibi,dennis cruz,denniscruz,hotsince82,jamiejones,seth troxler,sethtroxler,marcocarola,josephcapriati,loco dice,locodice,green velvet,greenvelvet,claude vonstroke,claudevonstroke,duke dumont,dukedumont,gorgoncity,camelphat,meduza,purpledisco machine,purplediscomachine,folamour,mochakk,francismercier,hugel,djsnake house,peggygou,honeydijon,masteratwork,mastersatwork,kerri chandler,kerrichandler,franky rizardo,frankyrizardo,mk,marckinchen,defected,bobsinclar,davidguetta,tiesto,marshmellojones,martinsolveig,benny benassi,bennybenassi,erickmorillo,reel2real,daftpunk,stardust,modjo,djrusso,crusy,sidepiece,noizu,wadeofficial,wade,westend,odden,odenfatzo,massanodj,notre dame,notredame,bakermat,ank ank,themba,shimza,caiiro,enoonapa,mrbelt wezol,joelcorry,jaxjones,regard,jonasblue,robinschulz,soulwax,alokk,alok,ferreck dawn,ferreckdawn,kolter,chrisstussy,dj koze,djkoze,rossy,maya jane coles,trikk,yamagucci,mrgee,basslineclubvibes,harveyblumler,dtailr,fonzo,delacour,antraum,traumer,artmann,jakejeffery,harunhuba,soundboarders,somtimesjah,sometimesjah,djibouti,tomos,jasonhersco,benvankuringen`,
    techno: `charlottedewitte,amelielens,adambeyer,carlcox,richiehawtin,janblomqvist,ninakraviz,taleofus,anyma,mathame,kevin de vries,kevindevries,argy,massano,colyn,mrak,innellea,artbat,boris brejcha,borisbrejcha,samuelpaganini,samuelpaganinitechno,sampaganini,ilariobellotechno,ilario alicante,ilarioalicante,enricosangiuliano,umek,alignment,shlomo,kobosil,klangkuenstler,klangkunstler,fjaak,dax j,daxj,bencloock,benklock,marceldettmann,oscarmulero,ihatemodels,ihate models,999999999,novah,azyr,cloudy,nicomoreno,indira paganotto,indirapaganotto,reinier zonneveld,reinierzonneveld,spacefrog,spfdj,patrickmason,sara landry,saralandry,holy priest,holypriest,trym,hardt antoine,odymel,onlynumbers,only numbers,vtss,hector oaks,hectoroaks,perc,surgeon,jeffmills,robert hood,roberthood,underground resistance,dave clarke,daveclarke,chris liebing,chrisliebing,len faki,lenfaki,rodhad,recondite,stephan bodzin,stephanbodzin,maceo plex,maceoplex,deborah de luca,deborahdeluca,fatimahajji,lilly palmer,lillypalmer,nusha,wehbba,layton giordani,laytongiordani,hi lo,hilo,eli brown techno,joyhauser,t78,mandidextrous,dustykid`,
    altro: `ayanakamura,dystinct,leto,himra,nonolagrinta,mauvaisdjo,tiakola,ninho,jul,gazo,sdm,booba,pnl,niska,soolking,naps,romeosantos,aventura,elchavaldelabachata,tameimpala,aceofbase,pinodangio,giulianopalma,wizkid,burnaboy,tyla,mileycyrus,fkatwigs,dualipa,theweekndpop,rihanna,beyonce,shakira,justinbieber,arianagrande,edsheeran,brunomars,coldplay,queen,abba,michaeljackson,maneskin,annalisa,elodie,mengoni,marcomengoni,irama,blanco,tananai,ligabue,vascorossi,jovanotti,maxpezzali,883`
  },
  // file, playlist e cartelle: dal nome più preciso al più largo
  TAG: [['dembow', /dembow/], ['funk', /funk ?(br|carioca|ostentac|mandel|automotiv|consciente|rj|sp\b)|(baile|brazil\w*|brasil\w*|carioca) funk|baile/], ['reggaeton', /reg+aeton|reggeton|perreo|latin|urbano|moombahton/], ['techno', /techno|afterlife|hard ?groove|schranz/], ['house', /house|garage|ibiza/],
    ['trapita', /(trap|rap|hip.?hop|drill) ?(ita|napoli)|(ital\w+|napolet\w+) (trap|rap|hip.?hop|drill)|\bita(l\w*)?\b/], ['trapusa', /(trap|rap|hip.?hop|drill) ?(usa?|america\w*|uk)\b|(american|us|uk|southern|east coast|west coast) (trap|rap|hip.?hop|drill)|old.?school|hip.?hop americano/]],
  RAPTAG: /\b(t?rap|hip.?hop|drill|grime|cloud rap|phonk)\b/, CLUBTAG: /\b(tech|dub|electro\w*|minimal|club|edm|dance|trance|rave|afro)\b/,
  CLUBS: [['house', /club ?house|house ?work|\b(tech|deep|afro|bass|progressive|future|soulful|ibiza|set)?[ -]?house\b|\bibiza\b/], ['techno', /\btechno\b|\bafterlife\b/]],
  TITLE: [['dembow', /\bdembow\b/], ['reggaeton', /\b(neo ?)?perreo\b|\breggaeton\b/], ['funk', /(?<!\b(uptown|the|p) )\bfunk\s*(\(.*\)|\.\w+)?$|\b(mtg|montagem|automotivo|mandelao|baile funk|funk (do|da|de|dos|das)|brazilian funk|phonk brasileiro|passinho|tuin tuin)\b/], ['techno', /\btechno (re)?mix\b|\((hard )?techno\b/], ['house', /\b(tech|afro|deep|bass)? ?house (re)?(mix|edit|version)\b/]],
  // parole che dicono la lingua di un titolo rap quando non si sa chi canta
  ITA: /\b(non|che|per|con|sono|della|dello|degli|delle|nella|sei|solo|senza|come|quando|perche|anni|soldi|notte|vita|mai|piu|mio|mia|miei|tuo|tua|nostra|questa|questo|ancora|sempre|cosa|dove|casa|strada|fra|bimba|amore|gli|di|il|una|uno|siamo|voglio|sangue|cuore|giorni|ragazz[aio]|milano|napoli|roma)\b/,

  txt: (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\$/g, 's').replace(/[_]+/g, ' '),
  norm(s) { return this.txt(s).replace(/(vevo|official|ufficiale| - topic)\s*$/, '').replace(/[^\p{L}\p{N}]+/gu, ''); },
  book() {
    if (this._bk) return this._bk; const m = new Map();
    for (const g in this.WHO) for (const n of this.WHO[g].split(',')) { const k = this.norm(n); if (k && !m.has(k)) m.set(k, g); } return (this._bk = m);
  },
  // artisti di un brano, il primo è il principale: artista, "feat.", titolo o nome del file "Artista - Titolo"
  names(t) {
    const cut = (s) => String(s || '').split(/\s*(?:[,/;&|+]|\b(?:feat|ft|featuring|with|vs|prod)\b\.?|\s[xX]\s)\s*/i), T = String(t.title || ''), out = cut(t.artist), f = /\b(?:feat|ft|featuring|with)\b\.?\s+([^)\]]+)/i.exec(T);
    const d = T.replace(/[([].*$/, '').split(/\s[-–—]\s/); if (d.length > 1) { out.push(...cut(d[0])); if (!t.artist) out.push(...cut(d[1])); }
    if (!t.artist && d.length < 2 && t.name) { const e = t.name.replace(/\.[^.]+$/, '').split(/\s[-–—]\s/); if (e.length > 1) out.push(...cut(e[0])); }
    if (f) out.push(...cut(f[1])); if (!t.artist && d.length < 2) out.push(...(T.match(/^mc\s+\S+/i) || []));
    return [...new Set(out.map((x) => x.trim()).filter((x) => x.length > 1))];
  },
  // un nome: quello che si sa, oppure "MC Qualcosa", che è quasi sempre funk brasiliano
  who(n, book = this.book()) { return book.get(this.norm(n)) || (/^mc\s+\S/i.test(n) && !/^mc (hammer|solaar|lyte|ren)\b/i.test(n) ? 'funk' : ''); },
  // voto degli artisti: chi canta con un italiano è in un brano italiano; altrimenti vince il principale, che pesa di più
  vote(list) {
    const v = {}; let any = ''; list.forEach((g, i) => { if (!g) return; any = any || g; v[g] = (v[g] || 0) + (i ? 1 : 1.6); });
    if (!any) return ''; if (v.trapita && (v.trapusa || v.altro) && !v.reggaeton && !v.house) return 'trapita';
    if (v.altro && Object.keys(v).length > 1) delete v.altro; return Object.keys(v).sort((a, b) => v[b] - v[a])[0];
  },
  from(rules, s) { for (const [g, r] of rules) if (r.test(s)) return g; return ''; },

  // ---------- cosa dice il resto della libreria ----------
  // playlist e cartelle in cui sta ogni brano, e gli artisti sconosciuti che cantano sempre con gli stessi. Si rifà solo se cambia qualcosa
  ver: 0, changed() { this.ver++; },
  // fino a 400 brani subito; con una libreria grande a pezzetti, e intanto vale quello di prima (la musica e lo schermo non aspettano)
  BIG: 400, NONE: { id: 0, place: new Map(), mate: new Map() },
  index() {
    const sig = libSign() + '|' + this.ver, c = this._ix; if (c && c.sig === sig) return c;
    if (lib.tracks.length > this.BIG || (c && performance.now() - c.at < 2500)) { this.soon(); return c || this.NONE; }
    for (const _ of this.build(sig)); return this._ix;
  },
  *build(sig) {
    const place = new Map(), put = (t, n) => { if (!t || !n) return; const l = place.get(t); if (!l) place.set(t, [n]); else if (!l.includes(n)) l.push(n); }, f = finder(), L = lib.tracks; let i = 0; yield;
    for (const p of Playlists.list.slice()) { if (p.smart || !p.keys.length) continue; const n = this.txt(Playlists.trail(p).map((x) => x.name).reverse().join(' / ')); for (const k of p.keys) { put(f(k), n); if (++i % 64 === 0) yield; } }
    for (const t of L) { for (const s of srcsOf(t)) for (const d of s.dirs) if (d) put(t, this.txt(d.split('/').reverse().join(' / '))); if (++i % 64 === 0) yield; }
    const mate = new Map(), B = this.book();
    for (const t of L) { if (++i % 16 === 0) yield; const N = this.names(t), g = N.map((n) => this.who(n, B)), v = this.vote(g); if (v) N.forEach((n, k) => { if (g[k]) return; const q = this.norm(n), m = mate.get(q) || mate.set(q, {}).get(q); m[v] = (m[v] || 0) + 1; }); }
    this._ix = { sig, at: performance.now(), place, mate, id: (this._id = (this._id || 0) + 1) };
  },
  // senza il ritmo: { id } oppure { rap: true } o { club: true } quando si sa la famiglia ma non quale delle due
  known(t) {
    const ix = this.index(), c = t._gk; if (c && c.t === t && c.id === ix.id && c.g === t.genre && c.n === t.title && c.w === t.artist && c.m === t.gm) return c.r;
    const r = this.look(t, ix); t._gk = { t, id: ix.id, g: t.genre, n: t.title, w: t.artist, m: t.gm, r }; return r;
  },
  look(t, ix) {
    if (t.gm && this.name(t.gm)) return { id: t.gm, gm: true };
    const P = ix.place.get(t) || []; let g, rap = false, club = false;
    for (const p of P) if ((g = this.from(this.CLUBS, p.replace(/house party/g, '')))) return { id: g };
    for (const x of String(t.genre || '').split('; ')) { const s = this.txt(x); if (!s || this.JUNK.test(s)) continue; if ((g = this.from(this.TAG, s))) return { id: g }; if (this.RAPTAG.test(s)) rap = true; else if (this.CLUBTAG.test(s)) club = true; }
    const T = this.txt(t.title); if ((g = this.from(this.TITLE, T))) return { id: g };
    const N = this.names(t); g = this.vote(N.map((n) => this.who(n))); if (g && !(rap && !/^trap/.test(g)) && !(club && !/^(house|techno)$/.test(g))) return { id: g };
    if (/\bfunk\b/.test(T) && !rap && !/uptown/.test(T)) return { id: 'funk' };
    for (const p of P) { if ((g = this.from(this.TAG, p))) { if (!rap || /^trap/.test(g)) return { id: g }; } if (this.CLUBTAG.test(p)) club = club || !rap; }
    if (!club) for (const n of N) { const m = ix.mate.get(this.norm(n)); if (m && (g = Object.keys(m).sort((a, b) => m[b] - m[a])[0]) && (!rap || /^trap/.test(g))) return { id: g, est: true }; }
    return rap ? { rap } : club ? { club } : null;
  },
  of(t) {
    const k = this.known(t); if (k && k.id) return k;
    const a = t.a, b = a ? trackBpm(t) : 0, club = () => ({ id: b >= 129.5 && b < 160 ? 'techno' : 'house', est: true }), rap = () => ({ id: this.ITA.test(this.txt(t.title)) ? 'trapita' : 'trapusa', est: true });
    if (k && k.rap) return rap(); if (!a) return null;
    if (k && k.club) return club();
    const g = Automix.genreOf(a); return g === 'club' ? club() : g === 'reggaeton' ? { id: 'reggaeton', est: true } : g === 'rap' || g === 'trap' ? rap() : null;
  },
  // per l'Automix. Se cantano insieme un rapper e uno del reggaeton (e né il file né il DJ dicono altro) resta '': decide il ritmo
  duet(t) { const g = this.names(t).map((n) => this.who(n)); return g.some((x) => /^trap/.test(x)) && g.some((x) => x === 'reggaeton' || x === 'dembow'); },
  fam(t) {
    const k = this.known(t), c = t._gk; if (c.f != null) return c.f;
    return (c.f = !k || (!k.gm && !Automix.tagGenre(t) && this.duet(t)) ? '' : k.rap || /^trap/.test(k.id) ? 'rap' : k.id === 'reggaeton' || k.id === 'dembow' ? 'reggaeton' : '');
  },
  id(t) { const g = this.of(t); return g ? g.id : 'altro'; },

  // ---------- viste: "Reggaeton" di una chiavetta, o di tutto quello che è in uso ----------
  // base = 'all' o 'usb:NOME'. Il nodo si usa come una cartella vera: stessi ordini, stesso Automix, "Copia tra le mie playlist"
  base(v) { return !v || v === 'all' ? 'all' : v.startsWith('usb:') ? v : v.startsWith('gen:') ? v.slice(v.indexOf('|') + 1) : ''; },
  pool(base) { return base.startsWith('usb:') ? lib.tracks.filter((t) => Usb.on(t, base.slice(4))) : Usb.pool(); },
  nodes: new Map(),
  node(v) {
    const i = v.indexOf('|'), gen = v.slice(4, i), base = v.slice(i + 1), name = this.name(gen); if (i < 0 || !name || (base.startsWith('usb:') && !Usb.get(base.slice(4)))) return null;
    if (!this.nodes.has(v)) this.nodes.set(v, { gen, base, dev: base.startsWith('usb:') ? base.slice(4) : '', path: '', name, folder: true, sub: [], get items() { return Genres.pool(base).filter((t) => Genres.id(t) === gen); } });
    return this.nodes.get(v);
  },
  init() {
    const el = document.createElement('div'); el.id = 'genBar'; el.className = 'genbar'; el.hidden = true; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Genere'); $('#lib').before(el);
    el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { setLibView(b.dataset.go); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } });
    el.addEventListener('wheel', (e) => { if (el.scrollWidth > el.clientWidth && !e.deltaX) { el.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false }); // rotella: scorre di lato
    // genere sbagliato: si trascina il brano su quello giusto e resta così
    const at = (e) => e.dataTransfer.types.includes('text/x-track') && e.target.closest('[data-gen]'), off = () => el.querySelectorAll('.drag').forEach((x) => x.classList.remove('drag'));
    el.addEventListener('dragover', (e) => { off(); const b = at(e); if (b) { e.preventDefault(); b.classList.add('drag'); } }); el.addEventListener('dragleave', off);
    el.addEventListener('drop', (e) => { off(); const b = at(e); if (!b) return; e.preventDefault(); e.stopPropagation(); this.set(byId(e.dataTransfer.getData('text/x-track')), b.dataset.gen); });
  },
  set(t, gen) {
    if (!t || t.peer || !this.name(gen) || (t.gm === gen)) return; t.gm = gen; saveTrackMeta(t); renderRow(t); this.draw(); if (/^gen:/.test(lib.view || '')) { updateLibHeader(); renderLibrary(true); }
    toast(`"${t.title}" ora sta in ${this.name(gen)}`);
  },
  // arrivano analisi, titoli e playlist: i numeri si aggiornano con calma, la lista aperta una volta sola quando l'analisi è finita
  soon() { if (!this._t) this._t = setTimeout(() => { this._t = 0; this.work(); }, 1500); },
  *steps() { const sig = libSign() + '|' + this.ver; if (!this._ix || this._ix.sig !== sig) yield* this.build(sig); let i = 0; for (const t of lib.tracks.slice()) { this.of(t); if (++i % 16 === 0) yield; } this._warm = this._ix.id; yield* Quality.build(); },
  async work() {
    if (this._w) return this.soon(); this._w = true; const was = this._warm;
    try { const it = this.steps(); let x; do { const t0 = performance.now(); do x = it.next(); while (!x.done && performance.now() - t0 < 8); if (!x.done) await new Promise((r) => setTimeout(r)); } while (!x.done); } finally { this._w = false; }
    this.draw(); if (this._warm !== was && lib.tracks.length > this.BIG) for (let i = LibRows.a; i < LibRows.b; i++) if (LibRows.arr[i]) renderRow(LibRows.arr[i]);
    if (/^gen:/.test(lib.view || '') && !(Analyzer.q.length + Analyzer.busy)) { const now = libFiltered(), old = LibRows.arr; if (now.length !== old.length || now.some((x, i) => x !== old[i])) { updateLibHeader(); renderLibrary(true); } }
  },
  draw() {
    const el = $('#genBar'); if (!el) return; const v = lib.view || 'all', base = this.base(v), L = base && !Jam.inShelf() ? this.pool(base) : [];
    if (!L.length) { el.hidden = true; el._h = ''; el.innerHTML = ''; return; }
    if (lib.tracks.length > this.BIG && (!this._ix || this._warm !== this._ix.id)) return this.soon(); // la prima volta si conta a pezzetti
    const n = {}; for (const t of L) { const g = this.id(t); n[g] = (n[g] || 0) + 1; }
    const cur = v.startsWith('gen:') ? v.slice(4, v.indexOf('|')) : '', b = (go, on, name, k, gen) => `<button data-go="${escapeHtml(go)}"${gen ? ` data-gen="${gen}"` : ''} class="${on ? 'on' : ''}" aria-pressed="${on}"${gen ? ` title="Solo ${name}. Se un brano è nel genere sbagliato, trascinalo qui"` : ''}>${name}<small>${k}</small></button>`;
    const h = b(base, !cur, 'Tutti', L.length) + this.LIST.filter(([g]) => n[g] || g === cur).map(([g, name]) => b(`gen:${g}|${base}`, g === cur, name, n[g] || 0, g)).join('');
    el.hidden = false; if (el._h !== h) { const x = el.scrollLeft; el._h = h; el.innerHTML = h; el.scrollLeft = x; }
  }
};
