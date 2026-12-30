#!/usr/bin/env python3
"""
Generates src/data/optionals.json containing all 48 official UPSC CSE Mains Optional Subjects:
- 25 Core (non-literature) Optional Subjects with official Paper I & Paper II syllabus units.
- 23 Literature Optional Subjects (22 Eighth Schedule languages + English) with Paper I & II structure.
Each user selects strictly 1 optional subject. All optional topics are tagged 'M' (Mains Only).
"""
import json
import re
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent.parent / "src" / "data"
OUT_DIR.mkdir(parents=True, exist_ok=True)

def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")

CORE_OPTIONALS = [
    ("Agriculture", "agriculture", "Sciences & Agriculture", [
        ("Paper I", "Ecology & Natural Resources", [
            "Ecology and its relevance to man, natural resources, sustainable management and conservation",
            "Physical and social environment as factors of crop distribution and production",
            "Agro-ecology, cropping patterns as indicators of environments, environmental pollution and hazards",
        ]),
        ("Paper I", "Agronomy, Weeds & Soil Science", [
            "Cropping patterns in different agro-climatic zones, impact of high-yielding and short-duration varieties",
            "Package of practices for important cereals, pulses, oilseeds, fibres, sugar, commercial and fodder crops",
            "Various types of forestry plantations — social forestry, agro-forestry and natural forests",
            "Weeds: characteristics, dissemination, association with crops, cultural, biological and chemical control",
            "Soil: physical, chemical and biological properties, soil formation, mineralogy, problem soils and reclamation",
            "Soil conservation, integrated watershed management, soil erosion and management",
            "Soil-plant-water relationships, irrigation scheduling, water-use efficiency, drainage and dryland agriculture",
        ]),
        ("Paper I", "Agricultural Economics & Extension", [
            "Farm management: scope, importance, farm planning and optimum resource use",
            "Agricultural economics: marketing, pricing, crop insurance, cooperatives, WTO and public distribution",
            "Agricultural extension: principles, methods, KVKs, NGOs, ICTs and rural development programmes",
        ]),
        ("Paper II", "Cell Biology, Genetics & Plant Breeding", [
            "Cell structure, function and cell cycle; synthesis, structure and function of genetic material",
            "Laws of heredity, chromosome structure, aberrations, linkage, crossing-over and mutation",
            "History of plant breeding, modes of reproduction, selfing, crossing, heterosis and breeding methods",
            "Seed production, certification, testing, storage and intellectual property rights (PPV&FR)",
        ]),
        ("Paper II", "Plant Physiology & Horticulture", [
            "Principles of plant physiology: absorption, translocation, photosynthesis, respiration, growth regulators",
            "Stress physiology: drought, salinity, temperature and photoperiodism/vernalization",
            "Major fruits, plantation crops, vegetables, spices and flower crops: cultivation, post-harvest handling",
        ]),
        ("Paper II", "Plant Protection & Food Production", [
            "Diagnosis and management of pests and diseases of field, vegetable and orchard crops (IPM)",
            "Food production and consumption trends in India, food security, nutrition, PDS and national policies",
        ]),
    ]),
    ("Animal Husbandry & Veterinary Science", "animal-husbandry", "Sciences & Agriculture", [
        ("Paper I", "Animal Nutrition", [
            "Partitioning of food energy within the animal, direct and indirect calorimetry, feeding standards",
            "Energy, protein, mineral and vitamin nutrition of ruminants, swine and poultry",
            "Rumen fermentation, feed additives, conservation of fodders and balanced ration formulation",
        ]),
        ("Paper I", "Animal Physiology & Reproduction", [
            "Blood circulation, respiration, excretion, endocrine glands and environmental physiology",
            "Growth, milk production, reproduction hormones, artificial insemination and embryo transfer",
        ]),
        ("Paper I", "Livestock Production & Genetics", [
            "Commercial dairy, meat, egg and wool production systems, housing and stress management",
            "Population genetics, Hardy-Weinberg law, breeding systems, selection methods and heritability",
            "Extension methods, technology transfer and livestock-based rural development programmes",
        ]),
        ("Paper II", "Anatomy, Pharmacology & Hygiene", [
            "Gross anatomy, histology and embryology of domestic animals and poultry",
            "General pharmacology, chemotherapy, toxicology and veterinary public health/hygiene",
        ]),
        ("Paper II", "Animal Diseases & Veterinary Public Health", [
            "Etiology, epidemiology, diagnosis and control of infectious/metabolic diseases of cattle, sheep, pigs, poultry",
            "Zoonoses, meat inspection, food hygiene, veterinary jurisprudence and disease eradication programmes",
        ]),
        ("Paper II", "Milk & Meat Products Technology", [
            "Quality, testing, processing, packaging and preservation of milk, dairy products and meat",
            "By-product utilization, grading, BIS/FSSAI standards and value-added livestock products",
        ]),
    ]),
    ("Anthropology", "anthropology", "Humanities & Social Sciences", [
        ("Paper I", "Foundations, Society & Culture", [
            "Meaning, scope and development of Anthropology; relationships with other disciplines & main branches",
            "Human evolution and emergence of Man: theories, primate behavior, fossil evidence (Australopithecus to Homo sapiens)",
            "Nature of culture & society; marriage, family, kinship, economic organization and political organization",
            "Religion, anthropological theories (Evolutionism, Functionalism, Structuralism, Post-modernism)",
            "Culture, language and communication; research methods (fieldwork, ethnography, participant observation)",
        ]),
        ("Paper I", "Biological & Applied Anthropology", [
            "Human genetics: Mendelian genetics, population genetics, chromosomal aberrations, genetic screening",
            "Ecological anthropology, epidemiological anthropology, human growth and development",
            "Ageing, senescence, human fertility, somatometry and applications (forensic, sports, nutrition, genetic counselling)",
        ]),
        ("Paper II", "Indian Archaeology & Civilization", [
            "Evolution of Indian culture and civilization: Paleolithic, Mesolithic, Neolithic, Chalcolithic, Indus Valley",
            "Paleo-anthropological evidence from India (Siwaliks, Narmada) and ethno-archaeology",
            "Demographic profile of India: linguistic and racial elements, growth and distribution",
        ]),
        ("Paper II", "Indian Social System & Caste", [
            "Traditional Indian social system: Varnashrama, Purushartha, Karma, Rina, Rebirth",
            "Caste system in India: origin, varna vs jati, dominant caste, Sanskritization, Westernization, Little & Great Traditions",
            "Indian village studies, linguistic/religious minorities, impact of Buddhism, Jainism, Islam, Christianity",
        ]),
        ("Paper II", "Tribal India & Development", [
            "Tribal situation in India: bio-genetic variability, linguistic and socio-economic characteristics",
            "Problems of tribal communities: land alienation, poverty, indebtedness, education, health, displacement",
            "History of tribal administration, PESA, Forest Rights Act, 5th & 6th Schedules, PVTGs and role of anthropology in development",
        ]),
    ]),
    ("Botany", "botany", "Sciences & Agriculture", [
        ("Paper I", "Microbiology & Plant Pathology", [
            "Viruses, bacteria, plasmids, structure and reproduction; microbial applications in agriculture/industry",
            "Important plant diseases (causal organisms, symptoms, etiology, control) and molecular basis of infection",
        ]),
        ("Paper I", "Cryptogams & Phanerogams", [
            "Algae, fungi, bryophytes, pteridophytes: classification, structure, reproduction and evolution",
            "Gymnosperms and angiosperms: comparative morphology, anatomy, taxonomy and botanical nomenclature",
            "Embryology, palynology, polyembryony, apomixis and floral evolution",
        ]),
        ("Paper I", "Plant Resource Development & Morphogenesis", [
            "Domestication, origin of cultivated plants, ethnobotany, medicinal/economic plants and timber",
            "Totipotency, polarity, tissue culture, somatic hybridization and micropropagation",
        ]),
        ("Paper II", "Cell Biology, Genetics & Evolution", [
            "Prokaryotic/eukaryotic cells, membrane transport, signal transduction, cell cycle and apoptosis",
            "Chromatin, replication, transcription, translation, gene regulation, linkage, mutation and cytogenetics",
            "Molecular evolution, organic evolution theories and speciation",
        ]),
        ("Paper II", "Plant Breeding, Biotech & Biostatistics", [
            "Plant breeding methods, heterosis, male sterility, genetic engineering, GM crops and bioinformatics",
            "Biostatistics: mean, variance, standard deviation, t-test, chi-square, ANOVA and regression",
        ]),
        ("Paper II", "Physiology, Biochemistry & Ecology", [
            "Water relations, mineral nutrition, photosynthesis, respiration, nitrogen fixation and secondary metabolites",
            "Phytohormones, photomorphogenesis, stress physiology and seed dormancy",
            "Ecological factors, community dynamics, ecosystems, biogeochemical cycles, biodiversity and conservation",
        ]),
    ]),
    ("Chemistry", "chemistry", "Sciences & Agriculture", [
        ("Paper I", "Physical Chemistry", [
            "Atomic structure, Heisenberg uncertainty, Schrödinger equation, quantum numbers and molecular orbital theory",
            "Chemical bonding (VBT, MOT, hybridization), gaseous state, real gases and liquid crystals",
            "Solid state: crystal systems, Bragg's law, defects, semiconductors and band theory",
            "Thermodynamics, chemical equilibrium, phase equilibria, electrochemistry and chemical kinetics",
            "Photochemistry, surface phenomena, catalysis and colloids",
        ]),
        ("Paper I", "Inorganic Chemistry", [
            "Bio-inorganic chemistry, coordination compounds (CFT, LFT, spectra, magnetism, reaction mechanisms)",
            "Main group chemistry, transition elements, lanthanides, actinides and organometallic chemistry",
        ]),
        ("Paper II", "Organic Reaction Mechanisms", [
            "Delocalized covalent bonding, aromaticity, Hückel's rule, reaction intermediates and stereochemistry",
            "Substitution, addition, elimination, rearrangement and pericyclic reactions (Woodward-Hoffmann rules)",
        ]),
        ("Paper II", "Synthetic & Natural Products", [
            "Named organic reactions, reagents in organic synthesis and photochemistry of organic compounds",
            "Polymers, carbohydrates, amino acids, proteins, nucleic acids and terpenoids/alkaloids",
        ]),
        ("Paper II", "Spectroscopy", [
            "Principles and structural elucidation using UV-Vis, IR, NMR (1H, 13C) and Mass Spectrometry",
        ]),
    ]),
    ("Civil Engineering", "civil-engineering", "Engineering", [
        ("Paper I", "Engineering Mechanics & Structural Analysis", [
            "Free body diagrams, friction, moments of inertia, bending moment & shear force, torsion, deflection",
            "Indeterminate structures, slope deflection, moment distribution, flexibility/stiffness matrices, influence lines",
            "Plastic analysis of beams and portal frames; structural steel & RCC design (LSM/WSM)",
        ]),
        ("Paper I", "Geotechnical Engineering", [
            "Soil classification, phase relationships, permeability, seepage, consolidation and shear strength",
            "Earth pressure theories, slope stability, bearing capacity, shallow and deep foundations",
        ]),
        ("Paper II", "Construction Tech & Management", [
            "Building materials (cement, concrete, steel, timber), masonry, admixtures and quality control",
            "Construction planning, CPM/PERT, resource levelling, cost optimization and equipment",
        ]),
        ("Paper II", "Fluid Mechanics & Water Resources", [
            "Hydrostatics, continuity/Bernoulli/momentum equations, boundary layers, pipe flow and open channel flow",
            "Hydraulic machines, hydrology (unit hydrograph, flood routing), irrigation, canal design and dams",
        ]),
        ("Paper II", "Environmental & Transportation Engineering", [
            "Water demand, treatment processes, sewerage, wastewater treatment, air pollution and solid waste",
            "Geometric design of highways, pavement design, traffic engineering, railway tracks and airport engineering",
        ]),
    ]),
    ("Commerce & Accountancy", "commerce-accountancy", "Commerce, Economics & Law", [
        ("Paper I", "Accounting & Finance", [
            "Financial Accounting: accounting standards, company accounts, amalgamation, reconstruction, cash flows",
            "Cost Accounting: job/process/contract costing, marginal costing, budgetary control, standard costing",
            "Taxation: Income Tax Act basics, computation of income, deductions, TDS and GST overview",
            "Auditing: company audit, internal control, vouching, verification and audit report",
        ]),
        ("Paper I", "Financial Management & Markets", [
            "Time value of money, capital budgeting, cost of capital, capital structure, dividend policy, working capital",
            "Financial Markets & Institutions: money/capital markets, SEBI, RBI, NBFCs, derivatives and mutual funds",
        ]),
        ("Paper II", "Organization Theory & Behaviour", [
            "Nature of organization, classical/neo-classical/modern theories, organizational design and structure",
            "Perception, personality, motivation, leadership, communication, group dynamics, conflict and culture",
        ]),
        ("Paper II", "HRM & Industrial Relations", [
            "Human resource planning, recruitment, training, performance appraisal, compensation and talent management",
            "Industrial relations: trade unions, collective bargaining, disputes, workers' participation and labour laws",
        ]),
    ]),
    ("Economics", "economics", "Commerce, Economics & Law", [
        ("Paper I", "Microeconomics", [
            "Marshallian & Walrasian approaches, consumer demand, indifference curves, revealed preference, elasticity",
            "Production, cost, market structures (perfect competition, monopoly, oligopoly, game theory), welfare economics",
        ]),
        ("Paper I", "Macroeconomics & Money/Banking", [
            "National income accounting, Keynesian/Classical/Monetarist/New Classical models, IS-LM framework",
            "Demand & supply of money, central banking, inflation, Philips curve, monetary policy and financial markets",
        ]),
        ("Paper I", "International Economics & Growth", [
            "Absolute/comparative advantage, Heckscher-Ohlin, terms of trade, tariffs/quotas, BOP and exchange rates",
            "Growth models (Harrod-Domar, Solow, endogenous growth), inequality, poverty and sustainable development",
        ]),
        ("Paper II", "Indian Economy: Pre- & Post-1991", [
            "Colonial economy, drain theory, land tenure, deindustrialization and early planning (1950–1991)",
            "Agriculture: Green Revolution, land reforms, MSP, food security, WTO AoA and rural credit",
            "Industry, services, infrastructure, disinvestment, LPG reforms (1991) and fiscal federalism",
            "Monetary policy (RBI, MPC), inflation targeting, banking reforms, external sector, FDI and trade policy",
            "Poverty, unemployment, inequality, human development, social sector schemes and recent Budget/Economic Survey",
        ]),
    ]),
    ("Electrical Engineering", "electrical-engineering", "Engineering", [
        ("Paper I", "Circuits, Signals & EM Theory", [
            "Network theorems, transient/steady-state analysis, two-port networks, Fourier/Laplace/Z-transforms",
            "Continuous & discrete signals and systems, sampling, DFT/FFT and linear time-invariant systems",
            "Maxwell's equations, wave propagation, transmission lines, waveguides and antennas",
        ]),
        ("Paper I", "Analog, Digital Electronics & Instrumentation", [
            "BJT/MOSFET amplifiers, op-amps, oscillators, Boolean algebra, combinational/sequential circuits, microprocessors",
            "Measurements, transducers, bridges, oscilloscopes and digital instrumentation",
        ]),
        ("Paper II", "Control Systems & Electrical Machines", [
            "Transfer functions, stability (Routh-Hurwitz, Nyquist, Bode, root locus), state-space and PID controllers",
            "Transformers, DC machines, induction motors, synchronous machines and fractional-kW motors",
        ]),
        ("Paper II", "Power Systems, Power Electronics & Comm", [
            "Power generation, transmission parameters, load flow, fault analysis, stability, switchgear and protection",
            "Power semiconductor devices, rectifiers, choppers, inverters, AC drives and HVDC",
            "AM/FM/PM, digital modulation (PSK/QAM), information theory and optical/satellite communication basics",
        ]),
    ]),
    ("Geography", "geography", "Humanities & Social Sciences", [
        ("Paper I", "Physical Geography", [
            "Geomorphology: landforms, endogenetic/exogenetic forces, Davis/Penck cycles, plate tectonics, slope development",
            "Climatology: temperature/pressure belts, jet streams, air masses, cyclones, Koppen/Thornthwaite classifications",
            "Oceanography: bottom relief, temperature/salinity, currents, waves, tides, coral reefs, marine resources",
            "Biogeography & Environmental Geography: soils, biomes, ecosystem principles, degradation and conservation",
        ]),
        ("Paper I", "Human Geography", [
            "Perspectives in Human Geography: determinism, possibilism, quantitative revolution, behavioralism, radicalism, feminism",
            "Economic Geography: world agriculture (Von Thunen), industry (Weber), trade, resources and energy crisis",
            "Population & Settlement Geography: demographic transition, migration, Central Place Theory, urban hierarchy",
            "Regional Planning: growth poles, balanced development, sustainable regional planning and models",
        ]),
        ("Paper II", "Geography of India", [
            "Physical Setting: structure, relief, drainage, Indian monsoon, climatic regions, soils and natural vegetation",
            "Resources & Agriculture: land, water, minerals, energy, Green Revolution, cropping patterns, agro-climatic zones",
            "Industry, Transport & Trade: industrial corridors, SEZs, ports, railways, aviation, IT and trade patterns",
            "Cultural Setting & Settlements: racial/linguistic/tribal diversity, urbanization, slums, smart cities",
            "Regional Development, Political Aspects & Contemporary Issues: federalism, inter-state disputes, disasters, climate change",
        ]),
    ]),
    ("Geology", "geology", "Sciences & Agriculture", [
        ("Paper I", "General Geology, Geomorphology & Structural", [
            "Solar system, Earth's interior, earthquakes, volcanoes, isostasy, continental drift and plate tectonics",
            "Geomorphic processes, landform evolution, remote sensing and GIS applications in geology",
            "Folds, faults, joints, unconformities, stress-strain analysis and stereographic projection",
        ]),
        ("Paper I", "Paleontology, Stratigraphy & Hydrogeology", [
            "Fossils, preservation, evolution of vertebrates/invertebrates/plants and biostratigraphy",
            "Principles of stratigraphy, Indian geological timescale (Precambrian to Quaternary), Gondwana & Deccan Traps",
            "Groundwater occurrence, Darcy's law, aquifer properties, water quality and artificial recharge",
        ]),
        ("Paper II", "Mineralogy, Petrology & Economic Geology", [
            "Crystallography, optical mineralogy, silicate structures and rock-forming minerals",
            "Igneous, sedimentary and metamorphic petrology: classification, textures, phase diagrams, origin",
            "Ore-forming processes, metallic/non-metallic mineral deposits of India, coal, petroleum and mining policy",
            "Geochemistry, cosmochemistry and environmental geology (landslides, seismic hazards, waste disposal)",
        ]),
    ]),
    ("History", "history", "Humanities & Social Sciences", [
        ("Paper I", "Ancient India (Sources to 750 CE)", [
            "Sources, prehistoric cultures, Indus Valley Civilization, Megalithic cultures, Aryans and Vedic period",
            "Mahajanapadas, Buddhism/Jainism, Mauryan Empire, Post-Mauryan contacts, Sangam age",
            "Guptas, Vakatakas, Harshavardhana, early regional kingdoms, art, architecture, science and society",
        ]),
        ("Paper I", "Medieval India (750–1707 CE)", [
            "Early medieval polity (750–1200), Cholas, agrarian economy, Bhakti & Sufi movements",
            "Delhi Sultanate: administration, economy, technology, culture and regional kingdoms (Vijayanagara, Bahmani)",
            "Mughal Empire: polity, mansabdari/jagirdari, economy, art/architecture, Aurangzeb and decline of Mughals",
        ]),
        ("Paper II", "Modern India (1707–1964)", [
            "European penetration, British expansion, colonial economic policies, land revenue and drain of wealth",
            "Social & religious reform movements, 1857 revolt, peasant/tribal uprisings and rise of nationalism",
            "Gandhian era, constitutional developments, revolutionary/left movements, Partition and Independence",
            "Post-Independence consolidation: princely states, linguistic reorganization, planning, foreign policy",
        ]),
        ("Paper II", "World History (18th Century–1991)", [
            "Enlightenment, American/French Revolutions, Industrial Revolution, Nationalism (Italy/Germany) and Imperialism",
            "World War I & II, Russian Revolution, Fascism/Nazism, decolonization, Cold War, NAM and fall of USSR",
        ]),
    ]),
    ("Law", "law", "Commerce, Economics & Law", [
        ("Paper I", "Constitutional & Administrative Law", [
            "Constitution, constitutionalism, Fundamental Rights, DPSPs, Fundamental Duties and basic structure doctrine",
            "Union/State executive, legislature, judiciary, federalism, emergency provisions and amendment procedure",
            "Administrative law: natural justice, delegated legislation, judicial review, writs, Ombudsman/Lokpal",
        ]),
        ("Paper I", "Public International Law", [
            "Nature, sources, relationship with municipal law, recognition, state succession, jurisdiction and extradition",
            "Treaties, UN organs, peacekeeping, peaceful settlement of disputes, Law of the Sea and human rights law",
        ]),
        ("Paper II", "Law of Crimes & Torts", [
            "General principles of criminal liability (IPC/BNS), defences, offences against state, body, property, defamation",
            "Torts: negligence, strict/absolute liability, vicarious liability, nuisance, trespass, defamation, consumer protection",
        ]),
        ("Paper II", "Law of Contracts & Contemporary Legal Dev", [
            "Contract formation, consideration, capacity, free consent, void agreements, remedies, sale of goods, partnership",
            "Contemporary legal developments: PIL, IPR, cyber laws, environmental law, arbitration and media law",
        ]),
    ]),
    ("Management", "management", "Commerce, Economics & Law", [
        ("Paper I", "OB, Organization Design & HRM", [
            "Managerial function, planning, decision-making, organizational structure, power, politics and change",
            "Individual/group behavior, motivation, leadership, communication and organizational culture",
            "HR planning, selection, training, appraisal, compensation, IR, trade unions and labour legislation",
        ]),
        ("Paper I", "Accounting & Financial Management", [
            "Financial & cost accounting, ratio analysis, cash flow, CVP analysis and standard costing",
            "Capital budgeting, cost of capital, leverage, dividend decisions, working capital and financial markets",
        ]),
        ("Paper I", "Marketing Management", [
            "Segmentation, targeting, positioning, product life cycle, pricing, distribution, promotion and digital marketing",
        ]),
        ("Paper II", "Quantitative Techniques, Operations & MIS", [
            "Probability, sampling, hypothesis testing, LP, transportation, queuing theory, simulation and decision trees",
            "Production planning, inventory (EOQ/JIT), TQM, Six Sigma, supply chain management and ERP/MIS",
        ]),
        ("Paper II", "Strategic Management & International Business", [
            "Industry/SWOT/BCG analysis, competitive strategies, diversification, mergers, corporate governance and CSR",
            "Globalization, WTO, FDI, MNC strategies, forex management and international trade documentation",
        ]),
    ]),
    ("Mathematics", "mathematics", "Sciences & Agriculture", [
        ("Paper I", "Linear Algebra, Calculus & Analytic Geometry", [
            "Vector spaces, matrices, eigenvalues, Cayley-Hamilton theorem, quadratic forms and diagonalization",
            "Functions of real variables, limits, continuity, differentiability, maxima/minima, multiple integrals",
            "Analytic geometry (3D): lines, planes, sphere, cone, cylinder, paraboloid, ellipsoid and hyperboloid",
        ]),
        ("Paper I", "ODE, Dynamics, Statics & Vector Analysis", [
            "First & higher order ODEs, Laplace transforms, orthogonal trajectories and Clairaut's equation",
            "Rectilinear/SHM/central force motion, equilibrium of rigid bodies, catenary and virtual work",
            "Vector calculus: gradient, divergence, curl, Gauss, Green and Stokes theorems",
        ]),
        ("Paper II", "Modern Algebra, Real & Complex Analysis", [
            "Groups, rings, integral domains, fields, homomorphisms and Lagrange/Sylow theorems",
            "Real analysis: sequences, series, uniform convergence, Riemann integration and improper integrals",
            "Complex analysis: analytic functions, Cauchy-Riemann, Cauchy integral theorem, residues and singularities",
        ]),
        ("Paper II", "LPP, PDE, Numerical Analysis & Mechanics", [
            "Linear programming: simplex, duality, transportation and assignment problems",
            "Partial differential equations (1st & 2nd order), heat/wave/Laplace equations and boundary value problems",
            "Numerical methods (Newton-Raphson, interpolation, quadrature, RK4), computer programming, mechanics & fluid dynamics",
        ]),
    ]),
    ("Mechanical Engineering", "mechanical-engineering", "Engineering", [
        ("Paper I", "Mechanics, Machines & Manufacturing", [
            "Engineering mechanics, strength of materials (Mohr's circle, beams, columns, torsion, thick cylinders)",
            "Theory of machines: kinematics, cams, gears, flywheels, balancing, governors and vibrations",
            "Engineering materials (phase diagrams, heat treatment), casting, forming, machining, metrology, CNC/CAD/CAM",
        ]),
        ("Paper I", "Industrial Engineering", [
            "Production planning, inventory control, scheduling, work study, quality control, PERT/CPM, OR and queuing",
        ]),
        ("Paper II", "Thermodynamics & Fluid Mechanics", [
            "Laws of thermodynamics, entropy, availability, gas power cycles, vapour cycles and psychrometry",
            "Fluid kinematics/dynamics, compressible flow, boundary layers, turbomachinery (turbines, pumps, compressors)",
        ]),
        ("Paper II", "Heat Transfer, IC Engines & Power Plants", [
            "Conduction, convection, radiation, heat exchangers and condensation/boiling",
            "IC engines (SI/CI, knocking, emissions), refrigeration, air conditioning and steam/gas/nuclear power plants",
        ]),
    ]),
    ("Medical Science", "medical-science", "Sciences & Agriculture", [
        ("Paper I", "Anatomy, Physiology & Biochemistry", [
            "Human anatomy: limbs, thorax, abdomen, pelvis, head & neck, neuroanatomy and embryology",
            "Physiology: neuro, cardiovascular, respiratory, renal, GI, endocrine, reproductive and blood physiology",
            "Biochemistry: organ function tests, vitamins, enzymes, metabolism, molecular biology and RIA/ELISA",
        ]),
        ("Paper I", "Pathology, Microbiology, Pharmacology & Forensic", [
            "General/systemic pathology, neoplasia, inflammation, hematology and major organ diseases",
            "Microbiology: bacteriology, virology, parasitology, mycology and immunology",
            "Pharmacology (autonomic, CVS, CNS, antimicrobial, chemotherapy) and Forensic Medicine/Toxicology",
        ]),
        ("Paper II", "General Medicine, Pediatrics & Dermatology", [
            "Internal medicine: CVS, respiratory, GI, renal, endocrine, neurology, hematology and infectious diseases",
            "Pediatrics (immunization, growth, neonatal care, IMNCI) and common dermatological conditions",
        ]),
        ("Paper II", "Surgery, OBG & Community Medicine", [
            "General surgery: trauma, shock, burns, GI/urology/orthopedic/neurosurgery principles and malignancies",
            "Obstetrics & Gynaecology: normal/abnormal pregnancy, contraception, gynaecological malignancies",
            "Preventive & Social Medicine: epidemiology, national health programmes, biostatistics, nutrition and health planning",
        ]),
    ]),
    ("Philosophy", "philosophy", "Humanities & Social Sciences", [
        ("Paper I", "Western Philosophy", [
            "Plato & Aristotle; Rationalism (Descartes, Spinoza, Leibniz) and Empiricism (Locke, Berkeley, Hume)",
            "Kant, Hegel, Moore, Russell, Logical Positivism, Wittgenstein, Husserl, Existentialism and Quine/Strawson",
        ]),
        ("Paper I", "Indian Philosophy", [
            "Charvaka, Jainism, Buddhism; Nyaya, Vaisheshika, Samkhya, Yoga, Mimamsa and Vedanta (Shankara, Ramanuja, Madhva)",
            "Aurobindo and modern Indian philosophical synthesis",
        ]),
        ("Paper II", "Socio-Political Philosophy", [
            "Social & political ideals: equality, justice, liberty; sovereignty (Austin, Bodin, Laski, Kautilya)",
            "Democracy, socialism, Marxism, secularism, humanism, multiculturalism, gender discrimination, caste & punishment theories",
        ]),
        ("Paper II", "Philosophy of Religion", [
            "Nature of God, proofs for God's existence, problem of evil, immortality, liberation, faith vs reason",
            "Religious knowledge, revelation, mysticism, religious pluralism and language of religion",
        ]),
    ]),
    ("Physics", "physics", "Sciences & Agriculture", [
        ("Paper I", "Mechanics, Waves & Optics", [
            "Newtonian mechanics, rigid body dynamics, Lagrangian/Hamiltonian mechanics, special relativity",
            "Oscillations, waves, interference, diffraction, polarization, lasers and holography",
        ]),
        ("Paper I", "Electricity, Magnetism & Thermodynamics", [
            "Electrostatics, magnetostatics, Maxwell's equations, EM waves, waveguides and circuits",
            "Laws of thermodynamics, kinetic theory, Maxwell-Boltzmann/Bose-Einstein/Fermi-Dirac statistics and blackbody",
        ]),
        ("Paper II", "Quantum Mechanics & Atomic/Molecular Physics", [
            "Wave-particle duality, Schrödinger equation, hydrogen atom, angular momentum, spin, perturbation theory",
            "Atomic spectra (Zeeman, Stark), molecular spectroscopy (rotational, vibrational, Raman, NMR, ESR)",
        ]),
        ("Paper II", "Nuclear, Particle & Solid State Physics", [
            "Nuclear properties, binding energy, fission/fusion, nuclear reactions, elementary particles and Standard Model",
            "Crystal structure, X-ray diffraction, band theory, semiconductors, superconductivity and digital electronics",
        ]),
    ]),
    ("Political Science & International Relations (PSIR)", "psir", "Humanities & Social Sciences", [
        ("Paper I", "Political Theory & Indian Political Thought", [
            "Political theory: meaning & approaches, theories of state, justice (Rawls), equality, rights, democracy, power",
            "Political ideologies: liberalism, socialism, Marxism, fascism, Gandhism and feminism",
            "Indian political thought: Dharmashastra, Arthashastra, Buddhist, Sir Syed, Sri Aurobindo, Gandhi, Ambedkar, M.N. Roy",
            "Western political thought: Plato, Aristotle, Machiavelli, Hobbes, Locke, Mill, Marx, Gramsci, Hannah Arendt",
        ]),
        ("Paper I", "Indian Government & Politics", [
            "Indian nationalism, making of the Constitution, salient features, Fundamental Rights, DPSPs and Union/State organs",
            "Grassroots democracy (PRIs), statutory institutions (ECI, CAG, UPSC, NHRC), federalism and planning",
            "Caste, religion & ethnicity in Indian politics, party system, social movements and challenges to democracy",
        ]),
        ("Paper II", "Comparative Politics & IR Theories", [
            "Comparative politics approaches, state in comparative perspective, representation, globalization",
            "IR theories: Idealist, Realist, Marxist, Functionalist, Systems; concepts of national interest, balance of power, security",
            "Changing international order, UN & reforms, global governance, EU/ASEAN/BRICS, human rights, environment, terrorism",
        ]),
        ("Paper II", "India & the World", [
            "Indian foreign policy determinants, NAM, India & South Asia (neighbourhood, SAARC, water/border disputes)",
            "India & Global South, India & major powers (USA, EU, Russia, China, Japan), UNSC reform, nuclear policy and Indo-Pacific",
        ]),
    ]),
    ("Psychology", "psychology", "Humanities & Social Sciences", [
        ("Paper I", "Foundations of Psychology", [
            "History, research methods, development of behaviour, sensation/attention/perception, learning and memory",
            "Thinking & problem solving, motivation & emotion, intelligence, aptitude, personality and attitudes/values",
            "Language & communication, issues in contemporary psychology",
        ]),
        ("Paper II", "Applied Psychology", [
            "Psychological measurement & testing, psychological well-being, mental disorders and therapeutic approaches",
            "Work/organizational psychology, educational psychology, community psychology and rehabilitation",
            "Application to disadvantaged groups, social integration, IT/media psychology, economic development, environment, gender, defence & sports",
        ]),
    ]),
    ("Public Administration", "public-administration", "Humanities & Social Sciences", [
        ("Paper I", "Administrative Theory", [
            "Introduction, meaning, scope, evolution (NPA, NPM, Good Governance), administrative thought (Taylor, Weber, Fayol, Mayo, Simon, Riggs)",
            "Administrative behaviour, organizations, accountability & control (legislative, executive, judicial, citizen charters)",
            "Administrative law, comparative public administration, development dynamics and personnel administration",
            "Public policy, techniques of administrative improvement (MIS, PERT/CPM, O&M) and financial administration",
        ]),
        ("Paper II", "Indian Administration", [
            "Evolution (Kautilya, Mughal, British), philosophical/constitutional framework, Union government & administration",
            "Public sector undertakings, plans & priorities, state government & district administration",
            "Civil services, financial management (budget, audit, CAG), administrative reforms (ARC reports), rural/urban local bodies",
            "Law and order administration, significant issues (values, ethics, RTI, e-governance, corruption, citizen-centricity)",
        ]),
    ]),
    ("Sociology", "sociology", "Humanities & Social Sciences", [
        ("Paper I", "Fundamentals of Sociology", [
            "Sociology as a discipline: emergence, scope, comparison with other social sciences, common sense & sociology",
            "Sociology as science, research methods & techniques (quantitative, qualitative, sampling, reliability/validity)",
            "Sociological thinkers: Karl Marx, Emile Durkheim, Max Weber, Talcott Parsons, Robert Merton, G.H. Mead",
            "Stratification & mobility (class, status, gender, ethnicity, caste), works & economic life, politics & society",
            "Religion & society, systems of kinship (family, household, marriage) and social change in modern society",
        ]),
        ("Paper II", "Indian Society: Structure & Change", [
            "Perspectives on Indian society (Indology, Structural-Functionalism, Marxist), impact of colonial rule",
            "Social structure: rural/agrarian structure, caste system, tribal communities, social classes, kinship, religion & society",
            "Social changes in India: visions of change, rural & agrarian transformation, industrialization & urbanization",
            "Politics & society, social movements (peasant, women, backward classes, environmental), population dynamics, challenges of transformation",
        ]),
    ]),
    ("Statistics", "statistics", "Sciences & Agriculture", [
        ("Paper I", "Probability, Inference & Linear Models", [
            "Probability theory, random variables, standard distributions, LLN, CLT and stochastic processes",
            "Statistical inference: estimation (MLE, UMVUE, Cramer-Rao), hypothesis testing (NP lemma, LRT, non-parametric)",
            "Linear inference, Gauss-Markov theorem, ANOVA, regression, multivariate analysis and design of experiments",
        ]),
        ("Paper II", "Industrial, Sampling, Econometrics & Demography", [
            "Sampling theory: SRS, stratified, systematic, cluster, ratio/regression estimation and multi-stage sampling",
            "Industrial statistics (SQC, control charts, acceptance sampling, reliability) and operations research",
            "Official statistics, Indian statistical system, econometrics (OLS, multicollinearity, heteroscedasticity, time series)",
            "Demography & psychometry: life tables, fertility/mortality rates, population projection and scaling",
        ]),
    ]),
    ("Zoology", "zoology", "Sciences & Agriculture", [
        ("Paper I", "Non-Chordata, Chordata & Ecology", [
            "Classification, anatomy and physiology of Protozoa to Echinodermata; origin and adaptive radiation of Chordates",
            "Comparative anatomy of integument, skeleton, circulatory, respiratory, nervous and urinogenital systems",
            "Ecology (biosphere, biomes, pollution, biodiversity, conservation), ethology and economic zoology",
            "Biostatistics (probability, correlation, regression, tests of significance) and instrumentation (microscopy, electrophoresis)",
        ]),
        ("Paper II", "Cell Biology, Genetics, Evolution & Systematics", [
            "Cell organelles, membrane transport, DNA replication, transcription, translation, biotechnology and genomics",
            "Mendelian/non-Mendelian genetics, sex determination, pedigree analysis, mutations and population genetics",
            "Evolution (theories, fossils, Hardy-Weinberg, continental drift) and zoological nomenclature/systematics",
        ]),
        ("Paper II", "Biochemistry, Physiology & Developmental Biology", [
            "Carbohydrates, lipids, proteins, enzymes, hormones, metabolism and bioenergetics",
            "Digestion, circulation, respiration, excretion, neurophysiology, muscle contraction and endocrinology",
            "Gametogenesis, fertilization, cleavage, organogenesis, teratogenesis, regeneration and cloning",
        ]),
    ]),
]

# All 23 Official UPSC Literature Optional Subjects
LITERATURE_LANGUAGES = [
    "Assamese", "Bengali", "Bodo", "Dogri", "English", "Gujarati", "Hindi",
    "Kannada", "Kashmiri", "Konkani", "Maithili", "Malayalam", "Manipuri",
    "Marathi", "Nepali", "Odia", "Punjabi", "Sanskrit", "Santhali", "Sindhi",
    "Tamil", "Telugu", "Urdu",
]

def main():
    subjects = []
    all_topics = []
    sort = 5000

    for name, sid, group, sections in CORE_OPTIONALS:
        topic_count = 0
        for paper, unit, bullets in sections:
            for idx, text in enumerate(bullets, 1):
                sort += 1
                topic_count += 1
                p_code = "P1" if paper == "Paper I" else "P2"
                tid = f"OPT-{sid.upper().replace('-', '')[:8]}-{p_code}-{topic_count:02d}"
                all_topics.append({
                    "id": tid,
                    "original_id": None,
                    "category": "optional",
                    "optional_id": sid,
                    "subject": name,
                    "section": paper,
                    "main_topic": unit,
                    "sub_topic": "",
                    "topic": text,
                    "page": None,
                    "exam": "M",
                    "book_exam": "M",
                    "sort_order": sort,
                })
        subjects.append({
            "id": sid,
            "name": name,
            "group": group,
            "is_literature": False,
            "topic_count": topic_count,
        })

    for lang in LITERATURE_LANGUAGES:
        sid = f"lit-{slug(lang)}"
        name = f"{lang} Literature"
        lit_sections = [
            ("Paper I", "History of Language", [
                f"Origin and historical development of {lang} language, scripts and major dialect/phonological features",
                f"Grammatical structure, vocabulary evolution and influence of classical/contact languages on {lang}",
            ]),
            ("Paper I", "History of Literature", [
                f"Early and medieval literary traditions, major poetic/prose movements and representative authors in {lang}",
                f"Modern {lang} literature: renaissance, nationalism, progressive/modernist trends, drama, novel and criticism",
            ]),
            ("Paper II", "Prescribed Prose & Drama Texts", [
                f"Critical textual study of UPSC-prescribed {lang} novel(s) and short story collections",
                f"Critical study of prescribed {lang} drama, essays and literary prose works",
            ]),
            ("Paper II", "Prescribed Poetry & Criticism", [
                f"First-hand reading and annotation/explanation of prescribed classical and medieval {lang} poetry",
                f"Critical study of prescribed modern {lang} poetry and key poetic themes/craft",
            ]),
        ]
        topic_count = 0
        for paper, unit, bullets in lit_sections:
            for text in bullets:
                sort += 1
                topic_count += 1
                p_code = "P1" if paper == "Paper I" else "P2"
                tid = f"OPT-LIT{slug(lang).upper()[:6]}-{p_code}-{topic_count:02d}"
                all_topics.append({
                    "id": tid,
                    "original_id": None,
                    "category": "optional",
                    "optional_id": sid,
                    "subject": name,
                    "section": paper,
                    "main_topic": unit,
                    "sub_topic": "",
                    "topic": text,
                    "page": None,
                    "exam": "M",
                    "book_exam": "M",
                    "sort_order": sort,
                })
        subjects.append({
            "id": sid,
            "name": name,
            "group": "Literature (Paper I & II)",
            "is_literature": True,
            "topic_count": topic_count,
        })

    # Verify strict ID uniqueness
    ids = [t["id"] for t in all_topics]
    assert len(ids) == len(set(ids)), f"Duplicate optional topic IDs detected! {len(ids)} vs {len(set(ids))}"

    out = {
        "total_subjects": len(subjects),
        "core_subjects": len(CORE_OPTIONALS),
        "literature_subjects": len(LITERATURE_LANGUAGES),
        "total_topics": len(all_topics),
        "subjects": subjects,
        "items": all_topics,
    }
    (OUT_DIR / "optionals.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"OK: {len(subjects)} optional subjects ({len(CORE_OPTIONALS)} core + {len(LITERATURE_LANGUAGES)} literature), {len(all_topics)} total optional topics")

if __name__ == "__main__":
    main()
