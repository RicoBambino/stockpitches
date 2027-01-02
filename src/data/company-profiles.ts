/**
 * Curated sector, country and one-line descriptions. The harvester only knows a ticker and a CIK,
 * so without this 106 of 113 companies were filed under "Equities / United States".
 * New companies fall back to the SIC code from EDGAR (see `sectorFromSic`).
 */
export interface CompanyProfile {
  name: string;
  sector: SectorName;
  industry: string;
  country: string;
  description: string;
  /** Large companies whose market cap we cannot compute from SEC data (mostly foreign filers). */
  largeCap?: boolean;
}

export type SectorName =
  | 'Technology'
  | 'Communication Services'
  | 'Consumer Discretionary'
  | 'Consumer Staples'
  | 'Financials'
  | 'Health Care'
  | 'Industrials'
  | 'Materials'
  | 'Energy'
  | 'Real Estate'
  | 'Utilities';

export const COUNTRY_CODES: Record<string, string> = {
  Guernsey: 'GG',
  'United States': 'US',
  Canada: 'CA',
  'United Kingdom': 'GB',
  Ireland: 'IE',
  Netherlands: 'NL',
  Denmark: 'DK',
  Sweden: 'SE',
  Switzerland: 'CH',
  Germany: 'DE',
  Italy: 'IT',
  Israel: 'IL',
  Singapore: 'SG',
  Taiwan: 'TW',
  China: 'CN',
  Mexico: 'MX',
  Chile: 'CL',
  Uruguay: 'UY',
  'Costa Rica': 'CR',
  Bermuda: 'BM',
};

type Row = [ticker: string, name: string, sector: SectorName, industry: string, country: string, description: string, largeCap?: true];

const US = 'United States';

const ROWS: Row[] = [
  ['SITC', 'SITE Centers', 'Real Estate', 'Shopping center REIT', US, 'Shopping center REIT selling its remaining properties and returning cash to shareholders.'],
  ['LPG', 'Dorian LPG', 'Energy', 'LPG shipping', US, 'Owns and operates very large gas carriers that ship liquefied petroleum gas.'],
  ['SHOP', 'Shopify', 'Technology', 'Commerce software', 'Canada', 'Software that merchants use to run online and physical stores, plus payments.'],
  ['RDDT', 'Reddit', 'Communication Services', 'Social media', US, 'Community discussion platform that sells advertising and licenses its data.'],
  ['FIS', 'Fidelity National Information Services', 'Financials', 'Bank technology', US, 'Core processing and payments software for banks and capital markets firms.'],
  ['TYL', 'Tyler Technologies', 'Technology', 'Government software', US, 'Software for US state and local governments, courts and schools.'],
  ['IA', 'Innovative Aerosystems', 'Industrials', 'Avionics', US, 'Avionics maker, formerly Innovative Solutions & Support.'],
  ['DIS', 'Walt Disney', 'Communication Services', 'Media and theme parks', US, 'Film, television, streaming, sports and theme parks.'],
  ['TCPC', 'BlackRock TCP Capital', 'Financials', 'BDC', US, 'Business development company that lends to mid-sized private companies.'],
  ['PBI', 'Pitney Bowes', 'Industrials', 'Mailing and shipping services', US, 'Mailing equipment, presort services and shipping software.'],
  ['TPB', 'Turning Point Brands', 'Consumer Staples', 'Tobacco and nicotine', US, 'Zig-Zag papers, Stoker’s smokeless tobacco, and the FRE and ALP nicotine pouches.'],
  ['ANT', 'Anthropic', 'Technology', 'Artificial intelligence', US, 'AI developer behind the Claude models.', true],
  ['NRP', 'Natural Resource Partners', 'Energy', 'Mineral royalties', US, 'Collects royalties on coal and other minerals, and owns a stake in a soda ash producer.'],
  ['MBGL', 'Mobility Global', 'Industrials', 'Vehicle data', US, 'Vehicle data business that owns CARFAX.'],
  ['TTD', 'The Trade Desk', 'Communication Services', 'Advertising technology', US, 'Platform that ad buyers use to purchase digital advertising.'],
  ['DECK', 'Deckers Outdoor', 'Consumer Discretionary', 'Footwear', US, 'Footwear company behind HOKA and UGG.'],
  ['NFLX', 'Netflix', 'Communication Services', 'Streaming', US, 'Subscription streaming service with a growing advertising tier.'],
  ['GPN', 'Global Payments', 'Financials', 'Payments', US, 'Payment processing for merchants.'],
  ['CDNS', 'Cadence Design Systems', 'Technology', 'Chip design software', US, 'Software used to design semiconductors and electronic systems.'],
  ['DUOL', 'Duolingo', 'Consumer Discretionary', 'Education apps', US, 'Language learning app with subscription and advertising revenue.'],
  ['TBBB', 'BBB Foods (Tiendas 3B)', 'Consumer Staples', 'Discount grocery', 'Mexico', 'Operates Tiendas 3B, a hard-discount grocery chain in Mexico.'],
  ['PRTH', 'Priority Technology', 'Financials', 'Payments', US, 'Merchant acquiring, payables and banking software.'],
  ['MELI', 'MercadoLibre', 'Consumer Discretionary', 'E-commerce and fintech', 'Uruguay', 'Latin America’s largest online marketplace and a fast-growing payments and credit arm.'],
  ['ENSG', 'Ensign Group', 'Health Care', 'Skilled nursing', US, 'Operates skilled nursing and senior living facilities.'],
  ['APP', 'AppLovin', 'Technology', 'Advertising technology', US, 'AI-driven advertising platform for mobile apps and online stores.'],
  ['PLOW', 'Douglas Dynamics', 'Industrials', 'Truck equipment', US, 'Snowplows and work truck equipment.'],
  ['CMCSA', 'Comcast', 'Communication Services', 'Cable and media', US, 'Broadband, wireless, NBCUniversal and theme parks.'],
  ['PANW', 'Palo Alto Networks', 'Technology', 'Cybersecurity', US, 'Network, cloud and security-operations software.'],
  ['ABX', 'Abacus Global Management', 'Financials', 'Life settlements', US, 'Buys and manages life insurance policies and related assets.'],
  ['GDOT', 'Green Dot', 'Financials', 'Banking as a service', US, 'Prepaid cards and the banking infrastructure behind partner programs.'],
  ['SMDS', 'DS Smith', 'Materials', 'Packaging', 'United Kingdom', 'European packaging business separated from International Paper.'],
  ['SPOT', 'Spotify', 'Communication Services', 'Audio streaming', 'Sweden', 'Music, podcast and audiobook streaming service.', true],
  ['CLBT', 'Cellebrite', 'Technology', 'Digital forensics', 'Israel', 'Digital forensics software for law enforcement and government agencies.'],
  ['LION', 'Lionsgate Studios', 'Communication Services', 'Film and TV production', US, 'Film and television studio with a large content library.'],
  ['CRM', 'Salesforce', 'Technology', 'Business software', US, 'Customer relationship management and business software.'],
  ['LOGC', 'ContextLogic Holdings', 'Industrials', 'Holding company', US, 'Former parent of Wish, now acquiring operating businesses and holding large tax losses.'],
  ['RELY', 'Remitly', 'Financials', 'Remittances', US, 'Digital cross-border money transfers.'],
  ['HWKN', 'Hawkins', 'Materials', 'Water treatment chemicals', US, 'Distributes water treatment and industrial chemicals.'],
  ['WSE', 'Wise', 'Financials', 'Cross-border payments', 'United Kingdom', 'Low-cost international money transfers and multi-currency accounts.', true],
  ['FRMI', 'Fermi America', 'Real Estate', 'Power and data center development', US, 'Developing a large private power campus for AI data centers in Texas.'],
  ['NVO', 'Novo Nordisk', 'Health Care', 'Pharmaceuticals', 'Denmark', 'Maker of Ozempic and Wegovy for diabetes and obesity.', true],
  ['SLGN', 'Silgan', 'Materials', 'Packaging', US, 'Metal containers, dispensing systems and custom packaging.'],
  ['BSP', 'Bending Spoons', 'Technology', 'Software acquirer', 'Italy', 'Buys and runs established consumer and business apps.', true],
  ['ONON', 'On Holding', 'Consumer Discretionary', 'Footwear', 'Switzerland', 'Premium running shoes and sportswear.', true],
  ['LKQ', 'LKQ', 'Consumer Discretionary', 'Auto parts', US, 'Distributes recycled and aftermarket vehicle parts in North America and Europe.'],
  ['IHRT', 'iHeartMedia', 'Communication Services', 'Radio and podcasts', US, 'Largest US radio broadcaster, with a podcast network and heavy debt.'],
  ['FBIN', 'Fortune Brands Innovations', 'Industrials', 'Home products', US, 'Moen faucets, Therma-Tru doors and Master Lock security products.'],
  ['WHF', 'WhiteHorse Finance', 'Financials', 'BDC', US, 'Business development company lending to lower mid-market companies.'],
  ['CNC', 'Centene', 'Health Care', 'Managed care', US, 'Health insurer focused on Medicaid, Medicare and marketplace plans.'],
  ['ROCK', 'Gibraltar Industries', 'Industrials', 'Building products', US, 'Building products and structures.'],
  ['FTRE', 'Fortrea', 'Health Care', 'Clinical research', US, 'Contract research organization that runs clinical trials for drug makers.'],
  ['SE', 'Sea Limited', 'Consumer Discretionary', 'E-commerce and gaming', 'Singapore', 'Shopee marketplace, Monee financial services and Garena games.', true],
  ['LUCK', 'Lucky Strike Entertainment', 'Consumer Discretionary', 'Bowling and leisure', US, 'Largest bowling center operator in the US, formerly Bowlero.'],
  ['SKYD', 'Skydance', 'Communication Services', 'Film and TV', US, 'Media group that owns major film, television and streaming brands and carries heavy merger debt.'],
  ['RYAAY', 'Ryanair', 'Industrials', 'Airlines', 'Ireland', 'Europe’s largest low-cost airline.', true],
  ['CCOI', 'Cogent Communications', 'Communication Services', 'Internet infrastructure', US, 'Internet access, wavelength and data transport services.'],
  ['THRM', 'Gentherm', 'Consumer Discretionary', 'Auto components', US, 'Heated and cooled seating and other thermal systems for vehicles.'],
  ['ASML', 'ASML', 'Technology', 'Semiconductor equipment', 'Netherlands', 'Sole maker of the EUV lithography machines used for advanced chips.', true],
  ['TE', 'T1 Energy', 'Industrials', 'Solar manufacturing', US, 'Solar module manufacturer, formerly FREYR Battery.'],
  ['CABO', 'Cable One', 'Communication Services', 'Broadband', US, 'Broadband and cable provider in small US cities, with heavy debt.'],
  ['SQM', 'SQM', 'Materials', 'Lithium and specialty nutrients', 'Chile', 'Lithium, iodine and specialty plant nutrients from Chile.', true],
  ['SNDA', 'Sonida Senior Living', 'Health Care', 'Senior housing', US, 'Owns and operates senior housing communities.'],
  ['VZLA', 'Vizsla Silver', 'Materials', 'Silver exploration', 'Canada', 'Developing the Panuco silver-gold project in Mexico.'],
  ['KTB', 'Kontoor Brands', 'Consumer Discretionary', 'Apparel', US, 'Owner of Wrangler and Lee.'],
  ['WULF', 'TeraWulf', 'Technology', 'Data centers', US, 'Data center operator serving AI tenants and Bitcoin mining.'],
  ['LXU', 'LSB Industries', 'Materials', 'Nitrogen chemicals', US, 'Makes ammonia and other nitrogen products for farms and industry.'],
  ['RBLX', 'Roblox', 'Communication Services', 'Online gaming', US, 'Platform for user-created games and virtual experiences.'],
  ['OTF', 'Blue Owl Technology Finance', 'Financials', 'BDC', US, 'Business development company lending mainly to software companies.'],
  ['CALM', 'Cal-Maine Foods', 'Consumer Staples', 'Eggs', US, 'Largest US producer of shell eggs.'],
  ['TSM', 'TSMC', 'Technology', 'Semiconductors', 'Taiwan', 'World’s largest contract chip manufacturer.', true],
  ['EVO', 'Evotec', 'Health Care', 'Drug discovery services', 'Germany', 'Drug discovery and development services.'],
  ['ANDG', 'Andersen Group', 'Industrials', 'Tax and advisory services', US, 'Tax, valuation and advisory firm.'],
  ['DAN', 'Dana', 'Consumer Discretionary', 'Auto components', US, 'Axles, driveshafts and drivetrain systems for vehicles.'],
  ['BBGI', 'Beasley Broadcast Group', 'Communication Services', 'Radio', US, 'US radio broadcaster with heavy debt.'],
  ['UNCY', 'Unicycive Therapeutics', 'Health Care', 'Biotechnology', US, 'Clinical-stage company developing kidney disease treatments.'],
  ['TFC', 'Truist Financial', 'Financials', 'Bank', US, 'Large regional bank in the US Southeast and Mid-Atlantic.'],
  ['EOSE', 'Eos Energy Enterprises', 'Industrials', 'Energy storage', US, 'Zinc-based batteries for grid storage.'],
  ['RCAT', 'Red Cat Holdings', 'Industrials', 'Drones', US, 'Drones for military and government customers.'],
  ['CTVA', 'Corteva', 'Materials', 'Crop protection', US, 'Agricultural inputs company; its Vylor business was separated in October 2026.'],
  ['CBAN', 'Colony Bankcorp', 'Financials', 'Bank', US, 'Community bank in Georgia.'],
  ['FISV', 'Fiserv', 'Financials', 'Payments and bank technology', US, 'Merchant payments, including Clover, and core bank processing.'],
  ['CLPT', 'ClearPoint Neuro', 'Health Care', 'Medical devices', US, 'Navigation systems for brain surgery and gene therapy delivery.'],
  ['EDU', 'New Oriental Education', 'Consumer Discretionary', 'Education', 'China', 'Tutoring, test preparation and education products in China.', true],
  ['SRG', 'Seritage Growth Properties', 'Real Estate', 'Property liquidation', US, 'Former Sears real estate, being sold off under a plan of liquidation.'],
  ['ESTA', 'Establishment Labs', 'Health Care', 'Medical devices', 'Costa Rica', 'Makes Motiva breast implants.'],
  ['LBTYA', 'Liberty Global', 'Communication Services', 'Telecom holding company', 'Bermuda', 'Holding company with European telecom and technology investments.'],
  ['AMN', 'AMN Healthcare', 'Health Care', 'Healthcare staffing', US, 'Travel nurse and healthcare staffing.'],
  ['ADIG', 'ADI Global Distribution', 'Industrials', 'Security products distribution', US, 'Distributes security, fire and audio-visual products to installers.'],
  ['IMUX', 'Immunic', 'Health Care', 'Biotechnology', US, 'Clinical-stage company developing multiple sclerosis therapies.'],
  ['SYM', 'Symbotic', 'Industrials', 'Warehouse automation', US, 'Warehouse robotics, with Walmart as its largest customer.'],
  ['ICMB', 'Investcorp Credit Management BDC', 'Financials', 'BDC', US, 'Small business development company lending to mid-sized companies.'],
  ['FLO', 'Flowers Foods', 'Consumer Staples', 'Packaged bread', US, 'Packaged bakery company behind Nature’s Own and Dave’s Killer Bread.'],
  ['DFH', 'Dream Finders Homes', 'Consumer Discretionary', 'Homebuilding', US, 'Asset-light homebuilder focused on the US Southeast and Texas.'],
  ['DAKT', 'Daktronics', 'Technology', 'Electronic displays', US, 'Scoreboards and large-format digital displays.'],
  ['BLLN', 'BillionToOne', 'Health Care', 'Molecular diagnostics', US, 'Prenatal and cancer blood tests.'],
  ['GLIBK', 'Liberty Capital (GCI)', 'Communication Services', 'Telecom', US, 'Parent of GCI, Alaska’s largest telecom provider.'],
  ['CNNE', 'Cannae Holdings', 'Financials', 'Holding company', US, 'Investment holding company with sports, restaurant and private company stakes.'],
  ['BHR', 'Braemar Hotels & Resorts', 'Real Estate', 'Hotel REIT', US, 'Luxury hotel REIT running a sale process.'],
  ['TTWO', 'Take-Two Interactive', 'Communication Services', 'Video games', US, 'Publisher of Grand Theft Auto, NBA 2K and Zynga mobile games.'],
  ['AMD', 'AMD', 'Technology', 'Semiconductors', US, 'CPUs and GPUs for data centers, PCs and gaming.'],
  ['FOA', 'Finance of America', 'Financials', 'Reverse mortgages', US, 'Reverse mortgages and home equity products for retirees.'],
  ['NPWR', 'NET Power', 'Utilities', 'Power technology', US, 'Developing gas power plants designed to capture their carbon emissions.'],
  ['SEG', 'Seaport Entertainment Group', 'Real Estate', 'Entertainment real estate', US, 'Owns New York’s Seaport district and other entertainment assets.'],
  ['TWST', 'Twist Bioscience', 'Health Care', 'Synthetic DNA', US, 'Manufactures synthetic DNA for research, diagnostics and drug discovery.'],
  ['OPTU', 'Optimum Communications', 'Communication Services', 'Cable', US, 'Cable and broadband operator, formerly Altice USA, with heavy debt.'],
  ['TEAD', 'Teads', 'Communication Services', 'Advertising technology', US, 'Digital advertising platform formed when Outbrain bought Teads.'],
  ['STEM', 'Stem', 'Technology', 'Energy software', US, 'Software and services for solar and battery projects.'],
  ['BLNE', 'Beeline Holdings', 'Financials', 'Digital mortgages', US, 'Online mortgage lender.'],
  ['PRPL', 'Purple Innovation', 'Consumer Discretionary', 'Mattresses', US, 'Mattresses and cushions.'],
  ['CVNA', 'Carvana', 'Consumer Discretionary', 'Online used cars', US, 'Buys, finances and sells used cars online.'],
  ['SKIL', 'Skillsoft', 'Technology', 'Corporate learning', US, 'Corporate training content and software.'],
  ['HAIN', 'Hain Celestial', 'Consumer Staples', 'Packaged food', US, 'Natural and organic packaged foods, with heavy debt.'],
  ['PACS', 'PACS Group', 'Health Care', 'Skilled nursing', US, 'Operates skilled nursing facilities.'],
  ['BUR', 'Burford Capital', 'Financials', 'Litigation Finance', 'Guernsey', 'Pays for commercial lawsuits in return for a share of the outcome.'],
  ['TEVA', 'Teva Pharmaceutical', 'Health Care', 'Pharmaceuticals', 'Israel', 'One of the largest makers of generic medicines, with a growing branded business.', true],
  ['VISN', 'Vistance Networks', 'Technology', 'Network Equipment', 'United States', 'Makes equipment for broadband and wireless networks. Formerly CommScope.'],
  ['TIGR', 'UP Fintech', 'Financials', 'Online Brokerage', 'China', 'Runs the Tiger Brokers trading app for investors in Asia.'],
  ['FWRD', 'Forward Air', 'Industrials', 'Freight & Logistics', 'United States', 'Moves time-sensitive freight by road and arranges transport for other carriers.'],
  ['NFE', 'New Fortress Energy', 'Utilities', 'LNG & Power', 'United States', 'Ships liquefied natural gas and builds power plants that run on it.'],
  ['CUBI', 'Customers Bancorp', 'Financials', 'Regional Bank', 'United States', 'Bank holding company for Customers Bank, which lends mainly to businesses.'],
  ['LLY', 'Eli Lilly', 'Health Care', 'Pharmaceuticals', 'United States', 'Drug maker behind the diabetes and weight-loss medicines Mounjaro and Zepbound.', true],
  ['FPH', 'Five Point Holdings', 'Real Estate', 'Land Development', 'United States', 'Plans and develops large residential communities in California.'],
  ['KVYO', 'Klaviyo', 'Technology', 'Marketing Software', 'United States', 'Email and text marketing software for online stores.'],
  ['NHI', 'National Health Investors', 'Real Estate', 'Health Care REIT', 'United States', 'Owns senior housing and medical buildings and leases them to operators.'],
  ['UNH', 'UnitedHealth Group', 'Health Care', 'Health Insurance', 'United States', 'Largest US health insurer, and owner of the care and pharmacy business Optum.', true],
  ['VZ', 'Verizon', 'Communication Services', 'Telecom', 'United States', 'Sells mobile and home internet service across the United States.', true],
];

export const COMPANY_PROFILES: Map<string, CompanyProfile> = new Map(
  ROWS.map(([ticker, name, sector, industry, country, description, largeCap]) => [
    ticker,
    { name, sector, industry, country, description, largeCap },
  ])
);

/** Broad sector from a SEC SIC code, for companies without a curated profile. */
export function sectorFromSic(sic: string | number | null | undefined): SectorName | null {
  const code = Number(sic);
  if (!Number.isFinite(code) || code <= 0) return null;
  if (code === 6798 || (code >= 6500 && code <= 6599)) return 'Real Estate';
  if (code >= 6000 && code <= 6799) return 'Financials';
  if ((code >= 2833 && code <= 2836) || (code >= 3841 && code <= 3851) || (code >= 8000 && code <= 8099) || code === 8731) return 'Health Care';
  if ((code >= 3570 && code <= 3579) || (code >= 3660 && code <= 3679) || (code >= 7370 && code <= 7379)) return 'Technology';
  if ((code >= 4800 && code <= 4899) || (code >= 2700 && code <= 2799) || (code >= 7800 && code <= 7899) || code === 7311) return 'Communication Services';
  if ((code >= 1200 && code <= 1399) || (code >= 2900 && code <= 2999) || code === 4400 || code === 4412) return 'Energy';
  if (code >= 4900 && code <= 4999) return 'Utilities';
  if ((code >= 2000 && code <= 2199) || (code >= 5400 && code <= 5499) || (code >= 100 && code <= 299) || code === 5912) return 'Consumer Staples';
  if ((code >= 1000 && code <= 1199) || (code >= 1400 && code <= 1499) || (code >= 2400 && code <= 2499) || (code >= 2600 && code <= 2699) || (code >= 2800 && code <= 2899) || (code >= 3200 && code <= 3399)) return 'Materials';
  if ((code >= 2200 && code <= 2399) || (code >= 3000 && code <= 3199) || (code >= 3710 && code <= 3719) || (code >= 5200 && code <= 5999) || (code >= 7000 && code <= 7299) || (code >= 7900 && code <= 7999) || (code >= 1520 && code <= 1531) || (code >= 2500 && code <= 2599)) return 'Consumer Discretionary';
  return 'Industrials';
}
