// World peaks for the label next to the growing mountain: the highest one already reached is shown.
// [metres, country code, name, German name, Hungarian name]; heights from Wikidata, peaks with disputed heights left out.
type Peak = [number, string, string, string?, string?];
const PEAKS: Peak[] = [
  [1014, 'HU', 'Kékes'], [1281, 'IT', 'Vesuvius', 'Vesuv', 'Vezúv'], [1345, 'GB', 'Ben Nevis'], [1603, 'CZ', 'Sněžka', 'Schneekoppe'], [2228, 'AU', 'Mount Kosciuszko'],
  [2502, 'CH', 'Säntis'], [2655, 'SK', 'Gerlachovský štít', 'Gerlsdorfer Spitze', 'Gerlachfalvi-csúcs'], [2864, 'SI', 'Triglav'], [2917, 'GR', 'Mount Olympus', 'Olymp', 'Olümposz'], [2962, 'DE', 'Zugspitze'],
  [3312, 'AT', 'Piz Buin'], [3355, 'ES', 'Monte Perdido'], [3404, 'ES', 'Aneto'], [3406, 'AR', 'Fitz Roy'], [3418, 'CH', 'Piz Kesch'], [3425, 'US', 'Mount Hood'], [3432, 'CR', 'Irazú'], [3451, 'CH', 'Piz Corvatsch'],
  [3470, 'CD', 'Nyiragongo'], [3475, 'PA', 'Volcán Barú'], [3479, 'ES', 'Mulhacén'], [3482, 'LS', 'Thabana Ntlenyana'], [3491, 'AR', 'Tronador'], [3503, 'CH', 'Sustenhorn'], [3509, 'IT', 'Hochfeiler'],
  [3537, 'GT', 'Volcán Atitlán'], [3553, 'CH', 'Monte Leone'], [3564, 'AT', 'Großes Wiesbachhorn'], [3586, 'CH', 'Galenstock'], [3612, 'CH', 'Tödi'], [3618, 'CA', 'Mount Assiniboine'], [3630, 'CH', 'Dammastock'], [3638, 'CH', 'Doldenhorn'],
  [3661, 'CH', 'Blüemlisalp'], [3690, 'CH', 'Balmhorn'], [3694, 'GL', 'Gunnbjørn Fjeld'], [3715, 'ES', 'Teide'], [3724, 'NZ', 'Mount Cook'], [3726, 'ID', 'Rinjani'], [3743, 'US', 'Mount Adams'], [3768, 'AT', 'Wildspitze'],
  [3776, 'JP', 'Mount Fuji', 'Fuji', 'Fudzsi'], [3794, 'AQ', 'Mount Erebus'], [3798, 'AT', 'Grossglockner', 'Großglockner'], [3820, 'CR', 'Cerro Chirripó'], [3841, 'IT', 'Monviso'], [3842, 'FR', 'Aiguille du Midi'],
  [3883, 'CH', 'Klein Matterhorn'], [3899, 'CH', 'Piz Palü'], [3905, 'IT', 'Ortler'], [3916, 'TR', 'Mount Erciyes', 'Erciyes', 'Erciyes'], [3934, 'CH', 'Bietschhorn'], [3952, 'TW', 'Yushan'], [3967, 'CH', 'Eiger'], [3976, 'GT', 'Acatenango'], [3985, 'CH', 'Fletschhorn'],
  [4010, 'CH', 'Lagginhorn'], [4027, 'CH', 'Allalinhorn'], [4048, 'CH', 'Piz Bernina'], [4061, 'IT', 'Gran Paradiso'], [4078, 'CH', 'Schreckhorn'], [4090, 'AM', 'Mount Aragats', 'Aragaz', 'Aragac'], [4095, 'MY', 'Mount Kinabalu', 'Kinabalu', 'Kinabalu'],
  [4110, 'CH', 'Mönch'], [4127, 'RW', 'Muhabura'], [4149, 'CH', 'Bishorn'], [4167, 'MA', 'Toubkal'], [4194, 'CH', 'Aletschhorn'], [4207, 'US', 'Mauna Kea'], [4221, 'CH', 'Zinalrothorn'], [4248, 'FR', 'Mont Blanc du Tacul'], [4274, 'CH', 'Finsteraarhorn'],
  [4309, 'CH', 'Grand Combin'], [4321, 'UG', 'Mount Elgon'], [4327, 'CH', 'Nadelhorn'], [4357, 'CH', 'Dent Blanche'], [4374, 'MN', 'Khüiten Peak', 'Chüiten-Gipfel', 'Hujtun-csúcs'], [4389, 'US', 'Mount Rainier'], [4401, 'US', 'Mount Elbert'],
  [4421, 'US', 'Mount Whitney'], [4437, 'CD', 'Mikeno'], [4465, 'FR', 'Mont Maudit'], [4478, 'CH', 'Matterhorn'], [4491, 'CH', 'Täschhorn'], [4506, 'CH', 'Weisshorn'], [4509, 'PG', 'Mount Wilhelm'], [4532, 'CH', 'Lyskamm', 'Liskamm'], [4546, 'CH', 'Dom'],
  [4562, 'TZ', 'Mount Meru'], [4618, 'CH', 'Grenzgipfel'], [4634, 'CH', 'Dufourspitze'], [4661, 'AQ', 'Mount Shinn'], [4709, 'AR', 'Domuyo'], [4751, 'ID', 'Puncak Trikora'], [4760, 'ID', 'Puncak Mandala'], [4776, 'EC', 'Pichincha'],
  [4810, 'FR', 'Mont Blanc'], [4848, 'IR', 'Alam-Kuh'], [4858, 'GE', 'Tetnuldi'], [4884, 'ID', 'Puncak Jaya', 'Carstensz-Pyramide'], [4890, 'UG', 'Mount Speke'], [4940, 'VE', 'Pico Humboldt'], [4949, 'US', 'Mount Sanford'], [4978, 'VE', 'Pico Bolívar'],
  [5016, 'EC', 'Tungurahua'], [5033, 'GE', 'Mount Kazbek', 'Kasbek', 'Kazbek'], [5073, 'CA', 'Mount Steele'], [5137, 'TR', 'Mount Ararat', 'Ararat', 'Ararát'], [5173, 'CA', 'King Peak'], [5193, 'GE', 'Shkhara', 'Schchara'], [5199, 'KE', 'Mount Kenya'],
  [5264, 'CL', 'Volcán Maipo'], [5304, 'US', 'Mount Foraker'], [5319, 'EC', 'El Altar'], [5357, 'NP', 'Gokyo Ri'], [5364, 'CO', 'Nevado del Huila'], [5410, 'CO', 'Ritacuba Blanco'], [5421, 'BO', 'Chacaltaya'], [5505, 'PE', 'Sara Sara'], [5530, 'PE', 'Ishinca'],
  [5557, 'PE', 'Huaytapallana'], [5597, 'PE', 'Nevado Mismi'], [5636, 'MX', 'Pico de Orizaba', 'Citlaltépetl'], [5642, 'RU', 'Mount Elbrus', 'Elbrus', 'Elbrusz'], [5672, 'PE', 'Ubinas'], [5697, 'CL', 'Lastarria'], [5758, 'EC', 'Antisana'],
  [5775, 'CO', 'Pico Cristóbal Colón'], [5790, 'EC', 'Cayambe'], [5825, 'PE', 'Misti'], [5856, 'CL', 'San José'], [5870, 'BO', 'Ollagüe'], [5881, 'MM', 'Hkakabo Razi'],
];

/** Highest listed peak at or below this height; none below the first one or once Kilimanjaro itself is reached. */
export function peakFor(metres: number, locale: string, top: number) {
  const p = metres >= top ? undefined : PEAKS.findLast(x => x[0] <= metres);
  if (!p) return null;
  const lang = locale.slice(0, 2), country = new Intl.DisplayNames([locale], { type: 'region' }).of(p[1])!;
  return { m: p[0], name: (lang === 'de' ? p[3] : lang === 'hu' ? p[4] : undefined) ?? p[2], country };
}
/** Label sits above the height line; near the top it goes below, clear of the summit text. */
export const peakBelow = (y: number) => y < 145;
