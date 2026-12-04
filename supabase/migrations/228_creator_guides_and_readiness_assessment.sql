-- Refresh creator business guides against the current industry priorities and
-- replace the five-question onboarding quiz with a scenario-based knowledge test.

-- Keep the old assessment and its attempts as an archived historical record.
UPDATE creator_learning_content
SET status = 'ARCHIVED',
    required = false,
    is_onboarding_step = false,
    updated_at = now()
WHERE slug = 'creator-onboarding-assessment'
  AND type = 'ASSESSMENT';

INSERT INTO creator_learning_content (
  title, slug, type, category, description, body,
  required, is_onboarding_step, onboarding_order, sort_order, status,
  assessment_config, published_at
)
SELECT
  'Creator Readiness Knowledge Assessment',
  'creator-readiness-knowledge-assessment',
  'ASSESSMENT', 'GETTING_STARTED',
  'Twenty scenario-based questions on accurate product claims, industry fit, challenge rules, referrals and creator safety.',
  E'This is the final knowledge check for Creator Onboarding. It has 20 scenario-based questions and an 85% pass mark. You have three attempts. Read each case carefully: some questions ask for every safe action, and unsafe claims can make an otherwise plausible answer wrong. If you miss a question, review the explanation and the linked Creator Guides before trying again.',
  true, true, 11, 100, 'PUBLISHED',
  '{"passingScore":85,"maxAttempts":3,"showIncorrect":true}'::jsonb,
  now()
WHERE NOT EXISTS (
  SELECT 1 FROM creator_learning_content
  WHERE slug = 'creator-readiness-knowledge-assessment'
);

INSERT INTO creator_assessment_questions (
  content_id, question, type, options, correct_keys, sort_order, feedback
)
SELECT a.id, q.question, q.type, q.options::jsonb, q.correct_keys::text[], q.sort_order, q.feedback
FROM creator_learning_content a
CROSS JOIN (VALUES
  (
    'A shop owner asks whether using MartPoint will guarantee higher profit next month. What is the safest, most useful reply?',
    'SINGLE',
    '[{"key":"a","text":"Yes. Better records always increase profit."},{"key":"b","text":"No system can promise a business result. Show how the relevant sales, stock or reporting workflow works, and let the owner judge its fit."},{"key":"c","text":"Say it will probably happen, as long as they post about it."}]',
    '{b}', 1,
    'Never guarantee profit or sales. Demonstrate a specific supported workflow, explain its limits and avoid promising a business outcome.'
  ),
  (
    'A skincare founder sells products in a shop and through Instagram/WhatsApp. Which opening angle best matches the approved readiness guidance?',
    'SINGLE',
    '[{"key":"a","text":"One product catalogue can support product visibility across in-store and online selling; keep customer records and plan repeat-purchase communication."},{"key":"b","text":"MartPoint formulates and certifies every skincare product automatically."},{"key":"c","text":"Lead with treatment bookings, therapist commissions and custom formulation because every skincare account has them."}]',
    '{a}', 2,
    'For skincare, lead with shared product inventory, physical and online visibility, customer records and repeat-purchase marketing. Specialist formula, treatment and batch workflows need a separate demonstration.'
  ),
  (
    'A skincare prospect asks you to show treatment appointment booking and batch costing in a video. What should you do first?',
    'SINGLE',
    '[{"key":"a","text":"Use a mock screen so the video feels complete."},{"key":"b","text":"Check those exact workflows in the prospect account or an approved demo, then describe only what the demonstration confirms."},{"key":"c","text":"Assume the Skincare profile enables every treatment and production feature."}]',
    '{b}', 3,
    'A business profile does not prove every specialist workflow is enabled or ready. Demonstrate each requested capability before making it a sales claim.'
  ),
  (
    'A supermarket with about 800 products wants to move from notebooks. Which onboarding plan is accurate?',
    'SINGLE',
    '[{"key":"a","text":"Promise all 800 items will import perfectly without checking the file."},{"key":"b","text":"Start with a catalogue review/import plan, validate sample products and barcodes, then practise receiving, checkout and daily reporting with staff."},{"key":"c","text":"Tell the owner MartPoint automatically prevents theft and expired stock."}]',
    '{b}', 4,
    'The pilot is useful onboarding evidence, not an import guarantee. Validate catalogue data and the store''s actual barcode, stock and reporting workflows.'
  ),
  (
    'A fashion boutique asks whether MartPoint will manage custom tailoring and production as well as ready-made clothing. What is the right answer?',
    'SINGLE',
    '[{"key":"a","text":"Promise both because fashion stores have size and colour variants."},{"key":"b","text":"Explain that standard product sales and verified size/colour variants are the current fit; custom tailoring and production must be tested before commitment."},{"key":"c","text":"Say variants automatically schedule sewing jobs."}]',
    '{b}', 5,
    'The current fashion story is ready-made products and variants where verified. Do not promise custom tailoring or production without tested workflows.'
  ),
  (
    'A print shop likes MartPoint''s quotes and invoices, then asks whether it is a complete production-management system. What must your answer include?',
    'SINGLE',
    '[{"key":"a","text":"Confirm quotes, invoices, payments and the order-management steps demonstrated in the existing deployment; separately verify each production-floor workflow."},{"key":"b","text":"Say yes because there is a Production Floor menu."},{"key":"c","text":"Promise machine scheduling, job costing and automated material planning without a demo."}]',
    '{a}', 6,
    'The supported print-shop story is customer records, quotations, invoices, payments and confirmed order workflows. A menu label does not prove full production-management readiness.'
  ),
  (
    'A phone dealer asks you to advertise per-device IMEI capture, warranty tracking and repairs. What is the safe response?',
    'SINGLE',
    '[{"key":"a","text":"Advertise the whole workflow because Electronics is a business profile."},{"key":"b","text":"Lead with stock, purchasing, sales history, customer accounts and online visibility; separately demonstrate IMEI, device warranty and repair workflows before promising them."},{"key":"c","text":"Say every phone warranty is automatically registered with the manufacturer."}]',
    '{b}', 7,
    'The immediate electronics fit is standard retail. IMEI tracking, device warranties and repairs each need direct validation.'
  ),
  (
    'A travel agency asks whether MartPoint can search live airline fares and issue tickets through a GDS. What should you tell them?',
    'SINGLE',
    '[{"key":"a","text":"Yes. The invoice screen is the same as airline ticketing."},{"key":"b","text":"This is a discovery opportunity. Standard customer, quote and invoice workflows may be demonstrated, but booking, GDS, ticketing and supplier integrations are not established by this guide."},{"key":"c","text":"Promise a GDS connection after the agency signs up."}]',
    '{b}', 8,
    'Travel agencies are an exploratory opportunity, not an established booking-platform release. Scope the agency''s workflow and do not present standard invoicing as GDS or ticketing.'
  ),
  (
    'You are approved as a creator and see an eligible active challenge in your portal. What action actually enrolls you?',
    'SINGLE',
    '[{"key":"a","text":"Nothing; approval automatically enters every creator into every challenge."},{"key":"b","text":"Open the challenge, check eligibility and dates, read and accept its terms, then select Join Challenge."},{"key":"c","text":"Submit the original Creator Network application again."}]',
    '{b}', 9,
    'Creator approval gives access to the portal, not automatic challenge entry. Eligible creators must explicitly join and accept the current challenge terms.'
  ),
  (
    'A creator joins a challenge and publishes one compliant post. Which statement about rewards is accurate?',
    'SINGLE',
    '[{"key":"a","text":"Joining or publishing guarantees a prize."},{"key":"b","text":"Rewards depend on the exact challenge terms, eligibility and judging/performance rules; participation alone guarantees nothing."},{"key":"c","text":"Every creator who submits before the deadline is paid equally."}]',
    '{b}', 10,
    'Challenge participation does not guarantee payment or an award. The live challenge page controls categories, thresholds, dates and reward terms.'
  ),
  (
    'A challenge brief requires a hashtag, a mention, a CTA and an approved tracking link. Which checklist is safe before publishing? (Select all that apply.)',
    'MULTI',
    '[{"key":"a","text":"Use the required hashtag and mention exactly as written in the brief."},{"key":"b","text":"Include the required CTA and place the correct MartPoint-issued tracking link in an approved placement."},{"key":"c","text":"Replace the tracking link with a shorter unapproved link so it looks cleaner."},{"key":"d","text":"Check the post against the challenge brief and prohibited claims."}]',
    '{a,b,d}', 11,
    'Follow the brief exactly, use the issued link in an allowed placement and check prohibited claims. Do not substitute an unapproved destination.'
  ),
  (
    'Your post gets many views, but the tracking dashboard shows no qualified enquiries. What may you claim?',
    'SINGLE',
    '[{"key":"a","text":"That every view is a converted customer."},{"key":"b","text":"Report views as views and enquiries as enquiries; do not describe reach or clicks as conversions without verified evidence."},{"key":"c","text":"Estimate a conversion count based on the number of likes."}]',
    '{b}', 12,
    'Views, clicks, leads, demos, sign-ups and customers are different measures. Report only what the evidence verifies and use the challenge''s stated metric.'
  ),
  (
    'A merchant sends you a screenshot containing customer names, phone numbers and sales figures. What should you do before using it in content?',
    'SINGLE',
    '[{"key":"a","text":"Post it because the merchant sent it to you."},{"key":"b","text":"Do not publish personal or private business data. Obtain permission and use an approved, safely redacted asset if the example is still useful."},{"key":"c","text":"Blur only the phone number; customer names and sales figures are always public."}]',
    '{b}', 13,
    'Protect customer personal information and private business figures. Permission does not remove the need to use safe, approved material.'
  ),
  (
    'You need a MartPoint screen image for a tutorial. Which source is approved?',
    'SINGLE',
    '[{"key":"a","text":"An interface you recreate in a design app."},{"key":"b","text":"Official screenshots and assets from Creator Kit, with any required challenge approval."},{"key":"c","text":"A screenshot from an unrelated POS product with its logo cropped out."}]',
    '{b}', 14,
    'Use official Creator Kit assets. Never fabricate the product interface or pass off another product''s screen as MartPoint.'
  ),
  (
    'A prospect asks whether a feature exists, but you cannot find it in approved materials and cannot demonstrate it. What is the best next step?',
    'SINGLE',
    '[{"key":"a","text":"Say yes if it sounds like a normal POS feature."},{"key":"b","text":"Tell the prospect you will confirm with the MartPoint team, record the exact workflow they need and avoid claiming support until verified."},{"key":"c","text":"Tell them the next release will include it."}]',
    '{b}', 15,
    'Do not guess or promise future product work. Capture the requirement and confirm the present capability with the team.'
  ),
  (
    'A creator reports follower and view numbers from their own profile, but the platform will not expose analytics to MartPoint. How should the numbers be described?',
    'SINGLE',
    '[{"key":"a","text":"As verified MartPoint analytics."},{"key":"b","text":"As creator-reported figures, clearly separated from independently verified data."},{"key":"c","text":"As guaranteed future reach."}]',
    '{b}', 16,
    'Self-reported statistics must not be presented as independently verified. If platform data cannot be retrieved, state that limitation.'
  ),
  (
    'A challenge post uses an accurate feature but omits the required CTA and tracking-link placement. What should happen?',
    'SINGLE',
    '[{"key":"a","text":"It is automatically compliant because the feature claim is correct."},{"key":"b","text":"Check the full brief: accuracy is necessary, but the CTA, link placement, platform and other required elements also matter."},{"key":"c","text":"The creator can add the CTA after the deadline and assume it counts."}]',
    '{b}', 17,
    'A post must meet the whole brief, not only feature accuracy. Correct missing elements within the challenge window and follow review instructions.'
  ),
  (
    'A creator receives a correction request because a submitted link is private and the post misses a required mention. What is the correct response?',
    'SINGLE',
    '[{"key":"a","text":"Make the post public, add the required mention, then submit the corrected public URL before the deadline and follow the portal feedback."},{"key":"b","text":"Send a private screenshot instead of fixing the public link."},{"key":"c","text":"Delete the submission and assume the team will find the corrected post."}]',
    '{a}', 18,
    'Correction requests should be addressed on the public post where possible, with a corrected public URL resubmitted before the deadline.'
  ),
  (
    'You want to demonstrate a sale with a realistic customer story. Which approach is safest? (Select all that apply.)',
    'MULTI',
    '[{"key":"a","text":"Use a clearly labelled dramatization or an authorised real example."},{"key":"b","text":"Show customer names and transaction details to make it convincing."},{"key":"c","text":"Use approved product screens and do not invent a customer result."},{"key":"d","text":"Avoid guaranteed earnings, fake discounts and fake urgency."}]',
    '{a,c,d}', 19,
    'Clearly label dramatizations, use approved assets, protect private data and avoid invented outcomes or misleading urgency.'
  ),
  (
    'A creator wants to use their own referral link to create a demo lead and improve their results. What should they do?',
    'SINGLE',
    '[{"key":"a","text":"Do it if the lead form accepts the submission."},{"key":"b","text":"Do not self-refer or create artificial activity; only genuine, eligible and verifiable outcomes count under the programme terms."},{"key":"c","text":"Ask a friend to submit duplicate leads instead."}]',
    '{b}', 20,
    'Do not manufacture or self-refer activity. Referral and challenge credit depends on genuine outcomes that meet the published rules.'
  )
) AS q(question, type, options, correct_keys, sort_order, feedback)
WHERE a.slug = 'creator-readiness-knowledge-assessment'
  AND NOT EXISTS (
    SELECT 1 FROM creator_assessment_questions e
    WHERE e.content_id = a.id AND e.sort_order = q.sort_order
  );

-- Recalculate existing onboarding readiness so creators who passed the archived
-- five-question check are prompted to take the new required assessment.
WITH required_items AS (
  SELECT id, type, assessment_config
  FROM creator_learning_content
  WHERE status = 'PUBLISHED' AND (required OR is_onboarding_step)
), totals AS (
  SELECT count(*)::numeric AS total FROM required_items
), creator_progress AS (
  SELECT o.creator_id,
         count(*) FILTER (
           WHERE p.status = 'COMPLETED'
             AND p.completed_at IS NOT NULL
             AND (r.type <> 'VIDEO' OR p.progress_pct >= 90)
             AND (r.type <> 'ASSESSMENT' OR p.score >= COALESCE((r.assessment_config->>'passingScore')::numeric, 70))
         )::numeric AS completed
  FROM creator_onboarding o
  CROSS JOIN required_items r
  LEFT JOIN creator_learning_progress p
    ON p.creator_id = o.creator_id AND p.content_id = r.id
  GROUP BY o.creator_id
)
UPDATE creator_onboarding o
SET status = CASE WHEN cp.completed = 0 THEN 'NOT_STARTED' ELSE 'IN_PROGRESS' END,
    progress_pct = CASE WHEN t.total > 0 THEN round(cp.completed * 100 / t.total) ELSE 0 END,
    assessment_passed = false,
    assessment_score = NULL,
    completed_at = NULL,
    ready_at = NULL,
    updated_at = now()
FROM creator_progress cp
CROSS JOIN totals t
WHERE cp.creator_id = o.creator_id;

-- Creator guide CMS: immediate target industries follow the attached readiness
-- ranking. Travel agencies remain discovery-only until booking workflows are proven.
INSERT INTO creator_business_guides (
  industry_slug, title, overview, common_problems, how_helps, features,
  content_angles, hooks, use_cases, claims_to_avoid, recommended_cta,
  related_links, status, sort_order, updated_at
)
VALUES
(
  'supermarkets', 'Supermarket & Mini Mart Creator Guide',
  'High-priority fit for established stores that need barcode checkout, stock accountability, purchasing and owner visibility. Validate the catalogue and workflows in each deployment.',
  ARRAY['Large product catalogues are hard to keep accurate','Attendants need a consistent way to record sales and payments','Owners cannot easily reconcile stock, purchases and daily totals','A growing store has outgrown paper records'],
  'Lead with product records, barcode checkout, purchases, daily business summaries and remote owner visibility. A large-catalogue pilot is useful onboarding evidence, not a guarantee of import speed or error-free stock.',
  ARRAY['Product catalogue and barcode sales','Purchasing and supplier records','Daily sales and payment summaries','Stock records and low-stock review','Owner reporting'],
  ARRAY['Onboard a store by validating a product sample before importing the full catalogue','Show a cashier recording a barcode sale and payment','Explain how an owner reviews daily activity and stock records'],
  ARRAY['Can you reconcile what was sold with what was received?','What should you validate before importing hundreds of products?','How can an owner review the day without relying on a handwritten total?'],
  ARRAY['A sample-product import and barcode test','A purchase receipt followed by a checkout sale','An owner reviewing the day’s sales and payment records'],
  ARRAY['Do not claim MartPoint eliminates theft, stockouts or expiry losses','Do not promise automatic replenishment or scale integration without a demonstration','Do not quote pilot catalogue size as a performance guarantee','Validate expiry, returns, weighted sales and branch transfers before making claims'],
  'See whether MartPoint fits your store. Request a demonstration through the link in bio.',
  '[]'::jsonb, 'PUBLISHED', 0, now()
),
(
  'general-retail', 'General Retail & Provision Store Creator Guide',
  'High-priority fit for owner-managed shops that have outgrown notebooks and spreadsheets.',
  ARRAY['Sales and cash records are scattered across notebooks','Owners cannot confidently reconcile stock and purchases','Customer account balances are difficult to follow','Reports take too long to prepare'],
  'Focus on straightforward POS, inventory, customer accounts, payment/cash records and owner reporting. Demonstrate the store’s exact roles, credit rules and reconciliation routine.',
  ARRAY['POS and receipts','Product and stock records','Purchasing','Customer records and account balances','Cash/payment reconciliation and reports'],
  ARRAY['Replace one day of notebook records with a recorded sales and payment workflow','Show how a purchase and customer account are recorded','Explain what an owner checks during daily close'],
  ARRAY['Can you find the sale and payment record from yesterday?','What happens to the stock record when a purchase is received?','How does the owner check a customer balance?'],
  ARRAY['A small shop’s first-day setup and staff practice','A customer account payment recorded against its balance','Comparing recorded daily totals with cash and transfer evidence'],
  ARRAY['Do not claim the system prevents every error or guarantees profit','Do not promise credit approval automation unless demonstrated','Do not present manufacturing or booking workflows as standard retail'],
  'See whether MartPoint fits your shop. Request a demonstration through the link in bio.',
  '[]'::jsonb, 'PUBLISHED', 10, now()
),
(
  'skincare-organic-cosmetics', 'Skincare & Cosmetics Creator Guide',
  'High-priority fit with existing customer deployment evidence. Start with one product inventory for shop and online sales, customer records, product visibility and repeat-purchase marketing.',
  ARRAY['Product information is inconsistent between the shop and online channels','Owners cannot easily see what customers bought before','Social media interest is difficult to turn into repeat purchases','A growing catalogue makes stock and product updates harder'],
  'Show how product records support physical and online visibility, how customer records help the business understand prior purchases, and how approved marketing can support follow-up. Treat recipes, batch costing, expiry automation, treatment booking and custom formulation as separate demo gates.',
  ARRAY['Shared product catalogue for physical and online selling','Product details and storefront visibility','Customer records','Repeat-purchase communication and campaign tools, where enabled'],
  ARRAY['How a product update can support both the shop floor and online catalogue','A repeat-purchase message based on an approved customer segment','A skincare owner checking customer and product records'],
  ARRAY['Do customers see the same product information in store and online?','What can the owner learn from customer purchase records?','How could the brand invite a past customer to return without promising a result?'],
  ARRAY['Add a product record and show its approved online product page','Find an existing customer record and explain what the record contains','Review a repeat-purchase campaign only after the marketing tool is demonstrated'],
  ARRAY['Do not claim MartPoint formulates, tests or certifies skincare products','Validate batch/expiry, recipe costing, treatment scheduling, commissions and custom-order stages before promising them','Do not claim marketing guarantees repeat purchases or sales','Do not expose customer skin, health or contact information in content'],
  'Explore the product and customer workflows with MartPoint. Request a demonstration through the link in bio.',
  '[]'::jsonb, 'PUBLISHED', 20, now()
),
(
  'fashion-stores', 'Fashion & Clothing Creator Guide',
  'Immediate target fit for boutiques selling ready-made clothing, shoes, bags and accessories. Size and colour variations should be shown only after confirming the store setup.',
  ARRAY['Staff cannot tell which size or colour is still in stock','Sales and stock notes do not stay in sync','Owners struggle to identify the styles customers actually buy','The online catalogue is difficult to keep current'],
  'Lead with standard product sales, stock control and catalogue visibility. Demonstrate variant stock and pricing for the exact product. Custom tailoring, garment production and made-to-measure order management are outside the standard promise until tested.',
  ARRAY['Product sales and stock records','Size/colour variants where verified','Purchasing and stock review','Online catalogue management'],
  ARRAY['Follow one ready-made product from stock receipt to sale','Explain why each size/colour option needs clear stock data','Show a product catalogue update after confirming the storefront'],
  ARRAY['Can you tell which size sold without recounting every rail?','What changes when each colour has its own stock record?','How do you keep ready-made product details clear online?'],
  ARRAY['A ready-made size/colour variant sale, if validated','A stock count against one popular style','A storefront product update using an approved product image'],
  ARRAY['Do not promise custom tailoring, production scheduling or made-to-measure tracking without testing','Do not promise every theme or catalogue syncs instantly; demonstrate the actual store','Do not promise a sales increase from using variants'],
  'Explore the retail workflow for your boutique. Request a demonstration through the link in bio.',
  '[]'::jsonb, 'PUBLISHED', 30, now()
),
(
  'printing', 'Printing & Branding Business Creator Guide',
  'High-priority fit supported by paying-customer evidence. Keep the sales story to customer records, quotations, invoices, payments and the order-management steps confirmed in the deployment.',
  ARRAY['Quotes and customer approvals are hard to trace','Jobs, invoices and payments are recorded in different places','Repeat corporate customers need a clear order history','Staff need a consistent way to see what is waiting for action'],
  'Show the confirmed customer, quote, invoice, payment and order steps using the print shop’s real setup. Check production-floor stages, artwork approvals, machine data, materials custody and online requests individually before discussing them.',
  ARRAY['Customer records','Quotations and invoices','Payment recording','Confirmed print-order management workflow'],
  ARRAY['Follow a customer enquiry through a confirmed quote and invoice','Explain how the shop finds payment history for a repeat customer','Show an order status only after confirming it in the actual deployment'],
  ARRAY['Can the team find the latest approved quote for a repeat client?','How are invoice and payment records connected to the customer?','Which job steps have been confirmed in this shop’s MartPoint setup?'],
  ARRAY['A demonstrated quote-to-invoice flow','A customer history and payment lookup','A confirmed order status update'],
  ARRAY['Do not claim MartPoint is a complete production-management system','Do not promise machine scheduling, automated costing or production capacity planning without proof','Validate artwork approval, customer-material custody, machine readings and online enquiries separately','Do not use a menu label as evidence that a workflow is enabled'],
  'Map your quote, payment and order workflow with MartPoint. Request a demonstration through the link in bio.',
  '[]'::jsonb, 'PUBLISHED', 40, now()
),
(
  'electronics-stores', 'Electronics & Phone Accessories Creator Guide',
  'Immediate target fit for phone-accessory dealers and small electronics retailers. Device serial, IMEI and warranty workflows need separate demonstration.',
  ARRAY['Owners need a clear stock and purchase history','Customers ask what is available before visiting the shop','The shop needs consistent customer, sale and payment records','Accessories and devices need different catalogue descriptions'],
  'Lead with stock management, sales history, purchasing, customer accounts and online product visibility. Validate per-device serials, dual-SIM IMEIs, warranties, repair tracking and wholesale terms before making those claims.',
  ARRAY['Product stock and purchasing','Sales history and customer records','Online product visibility','Serial/IMEI and warranty only when tested'],
  ARRAY['Show how an owner checks a product record and prior sale','Explain what a customer account can show','Demonstrate serial or warranty handling only with an approved test unit and workflow'],
  ARRAY['Can the owner find the purchase and sale history for this item?','What can a customer see in the online product catalogue?','Which device-specific fields were verified before filming?'],
  ARRAY['A stock receipt and product lookup','A customer sale history lookup','A validated serialized-device sale, if the store’s setup passes a complete demonstration'],
  ARRAY['Do not promise IMEI capture, device-level warranties, repair operations or manufacturer registration without direct validation','Do not publish a real IMEI, serial number, customer name or receipt','Do not promise that online product visibility means live reservation or delivery availability'],
  'See whether MartPoint fits your electronics shop. Request a demonstration through the link in bio.',
  '[]'::jsonb, 'PUBLISHED', 50, now()
),
(
  'travel-agencies', 'Travel Agency Discovery Guide',
  'Exploratory opportunity, not an immediate standard-industry sales claim. Scope the agency’s workflow before discussing product fit.',
  ARRAY['Customer enquiries, service quotes and payments may be split across messages and spreadsheets','An agency may need to distinguish its service fee from third-party supplier charges','Cancellations, date changes and refunds can create complex reconciliation needs'],
  'A creator may demonstrate standard customer, quotation, invoice and payment workflows only if they fit the agency’s service model and are confirmed in its account. MartPoint is not represented here as a travel booking or ticketing platform.',
  ARRAY['Customer records','Standard quotations','Invoices and payment records'],
  ARRAY['Map an enquiry-to-quote-to-invoice flow for one agency service','Explain what needs to be clarified about supplier charges and refunds','Turn an unverified feature request into a discovery question'],
  ARRAY['Does your agency need a service quote, a live reservation, or both?','Which charges belong to the agency and which belong to a supplier?','What happens when a booking changes or is cancelled?'],
  ARRAY['A discovery interview using one real, anonymised service example','A standard quote and invoice demonstration where applicable','A clear list of booking requirements for the product team'],
  ARRAY['Do not claim GDS, airline search, ticket issuance, hotel inventory, visa case management or itinerary automation','Do not imply standard POS invoices are travel reservations','Validate foreign exchange, supplier settlements, cancellations, privacy and integrations before any commitment'],
  'Ask the MartPoint team to review your workflow before making a product decision.',
  '[]'::jsonb, 'PUBLISHED', 90, now()
)
ON CONFLICT (industry_slug) DO UPDATE SET
  title = EXCLUDED.title,
  overview = EXCLUDED.overview,
  common_problems = EXCLUDED.common_problems,
  how_helps = EXCLUDED.how_helps,
  features = EXCLUDED.features,
  content_angles = EXCLUDED.content_angles,
  hooks = EXCLUDED.hooks,
  use_cases = EXCLUDED.use_cases,
  claims_to_avoid = EXCLUDED.claims_to_avoid,
  recommended_cta = EXCLUDED.recommended_cta,
  related_links = EXCLUDED.related_links,
  status = EXCLUDED.status,
  sort_order = EXCLUDED.sort_order,
  updated_at = now();
