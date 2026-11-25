"""Feature contract tests: no actual Google data is written."""
import os,sys,unittest,json,csv
from datetime import datetime,timezone
from pathlib import Path
from unittest.mock import patch,AsyncMock
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from fastapi.testclient import TestClient
import server
class Features(unittest.TestCase):
 def setUp(self):
  self.c=TestClient(server.app)
  self.m={'store_id':'test-store','name':'Test only','address':'Busan','small_business_status':'verified','verified_until':'2099-12-31','evidence_registered':True,'participating':True,'food_ids':[]}
  self.payload={'submission_id':'test-submit-123456789','language':'ja','profile':{'country':'JP','gender':'non_binary','age_band':'25_34'},'consent':{'agreed':True,'version':server.POLICY_VERSION,'agreed_at':datetime.now(timezone.utc).isoformat()},'adult_confirmed':False,'records':[{'slot':i,'food_id':fid,'store_id':'test-store','rating':4.5} for i,fid in enumerate(list(server.FOOD)[:5])]}
 def test_four_languages_and_images(self):
  foods=self.c.get('/api/foods').json();self.assertEqual(len(foods),12)
  for f in foods:
   for lang in ('ko','en','zh','ja'):
    for key in ('name','subtitle','story','notice','area','order'):self.assertTrue(f[key][lang])
    self.assertEqual(len(f['story'][lang]),7)
   self.assertEqual(self.c.get(f['image']).status_code,200)
 def test_rating_validation(self):
  for invalid in [0,5.5,4.2]:
   self.payload['records'][0]['rating']=invalid;self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,422)
 def test_consent_and_under14(self):
  self.payload['consent']['agreed']=False;self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,422)
  self.payload['consent']['agreed']=True;self.payload['profile']['age_band']='under14';self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,422)
 def test_custom_name_required(self):
  self.payload['records'][0]['food_id']=None;self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,422)
 def test_unknown_food_and_duplicates(self):
  self.payload['records'][0]['food_id']='fake';self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,422)
  self.payload['records'][0]['food_id']=self.payload['records'][1]['food_id'];self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,422)
 def test_no_photo_or_extra_profile_data(self):
  self.payload['records'][0]['photo']='base64';self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,422)
  del self.payload['records'][0]['photo'];self.payload['profile']['email']='x@y.com';self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,422)
 def test_unverified_and_expired_merchants(self):
  for status in ['unconfirmed','ineligible']:
   with patch.object(server,'registry',AsyncMock(return_value=[{**self.m,'small_business_status':status}])):
    self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,422)
  with patch.object(server,'registry',AsyncMock(return_value=[{**self.m,'verified_until':'2000-01-01'}])):
   self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,422)
 def test_submit_profile_rating_and_custom(self):
  self.payload['records'][0].update(food_id=None,custom_name='市場のトッポッキ')
  mock=AsyncMock(return_value={'ok':True,'submission_id':self.payload['submission_id']})
  with patch.object(server,'registry',AsyncMock(return_value=[self.m])),patch.object(server,'script_call',mock):
   r=self.c.post('/api/submit',json=self.payload);self.assertEqual(r.status_code,200,r.text)
  sent=mock.call_args.args[0];self.assertEqual(sent['profile']['gender'],'non_binary');self.assertEqual(sent['records'][0]['rating'],4.5);self.assertEqual(sent['records'][0]['custom_name'],'市場のトッポッキ')
  self.assertNotIn('photo',json.dumps(sent));self.assertEqual(sent['records'][0]['store_name'],'Test only')
 def test_public_candidate_never_becomes_eligible(self):
  with patch.object(server,'registry',AsyncMock(return_value=[])):
   r=self.c.get('/api/merchants?q=국수').json();self.assertEqual(r['items'],[]);self.assertGreater(len(r['candidates']),0)
 def test_supplied_csv_filters_closed_stores(self):
  rows=server.candidates();self.assertEqual(len(rows),41917);self.assertEqual(len({r['candidate_id'] for r in rows}),len(rows));self.assertTrue(all(r['address'].startswith('부산') for r in rows))
 def test_alcohol_minor(self):
  self.payload['records'][0]['food_id']='sanseong-makgeolli';self.payload['adult_confirmed']=True;self.payload['profile']['age_band']='14_18';self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,422)
 def test_malformed_verification_date(self):
  self.assertEqual(server.parse_merchant({'store_id':'a','small_business_status':'verified','verification_source':'x','verified_until':'zzz'})['small_business_status'],'unconfirmed')
 def test_menu_restriction(self):
  with patch.object(server,'registry',AsyncMock(return_value=[{**self.m,'food_ids':['gupo-guksu']}])):
   self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,422)
 def test_manual_stores_without_registry(self):
  for r in self.payload['records']:r.update(store_id='manual-test',store_source='manual',store_name='시장 떡볶이집')
  mock=AsyncMock(return_value={'ok':True,'submission_id':self.payload['submission_id']})
  registry=AsyncMock(side_effect=AssertionError('Manual entries must not need a registry'))
  with patch.object(server,'registry',registry),patch.object(server,'script_call',mock):
   response=self.c.post('/api/submit',json=self.payload);self.assertEqual(response.status_code,200,response.text)
  sent=mock.call_args.args[0];self.assertEqual(sent['action'],'submit_v3');self.assertEqual(sent['records'][0]['store_verification'],'unconfirmed');self.assertEqual(sent['records'][0]['store_name'],'시장 떡볶이집');registry.assert_not_called()
 def test_public_store_selection_uses_canonical_data(self):
  c=server.candidates()[0]
  for r in self.payload['records']:r.update(store_id='public-'+c['candidate_id'],store_source='public_data',store_name='spoofed name')
  mock=AsyncMock(return_value={'ok':True,'submission_id':self.payload['submission_id']})
  with patch.object(server,'script_call',mock):
   response=self.c.post('/api/submit',json=self.payload);self.assertEqual(response.status_code,200,response.text)
  sent=mock.call_args.args[0];self.assertEqual(sent['records'][0]['store_name'],c['name']);self.assertEqual(sent['records'][0]['store_verification'],'unconfirmed')
 def test_manual_name_required(self):
  for r in self.payload['records']:r.update(store_id='manual-test',store_source='manual',store_name='   ')
  self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,422)
 def test_slow_registry_does_not_block_public_search(self):
  async def slow():
   await server.asyncio.sleep(1)
   return []
  with patch.object(server,'registry',slow),patch.object(server,'MERCHANT_LOOKUP_TIMEOUT',.01):
   config=self.c.get('/api/config');self.assertEqual(config.status_code,200);self.assertFalse(config.json()['merchant_registry_available'])
   results=self.c.get('/api/merchants?q=국밥');self.assertEqual(results.status_code,200);self.assertGreater(len(results.json()['candidates']),0)
 def test_official_market_codes_and_search(self):
  markets=server.market_by_code();self.assertEqual(len(markets),158)
  self.assertEqual(markets['a51010013']['name'],'부평깡통시장')
  with patch.object(server,'registry',AsyncMock(return_value=[])):
   for query in ['부평','a51010013']:
    results=self.c.get('/api/merchants',params={'q':query}).json()
    self.assertIn('a51010013',[r['market_code'] for r in results['markets']])
 def test_market_stall_is_canonical_and_unverified(self):
  for r in self.payload['records']:r.update(store_id='manual-market-a51010013',store_source='manual',store_name='untrusted market name',market_code='a51010013',market_stall='12번 노점')
  mock=AsyncMock(return_value={'ok':True,'submission_id':self.payload['submission_id']})
  with patch.object(server,'script_call',mock):
   response=self.c.post('/api/submit',json=self.payload);self.assertEqual(response.status_code,200,response.text)
  sent=mock.call_args.args[0];r=sent['records'][0];self.assertEqual(r['store_name'],'부평깡통시장 · 12번 노점');self.assertEqual(r['store_id'],'manual-market-a51010013');self.assertEqual(r['store_source'],'manual');self.assertEqual(r['store_verification'],'unconfirmed')
 def test_market_without_stall_can_be_recorded(self):
  for r in self.payload['records']:r.update(store_id='manual-market-a51010013',store_source='manual',store_name='부평깡통시장',market_code='a51010013')
  mock=AsyncMock(return_value={'ok':True,'submission_id':self.payload['submission_id']})
  with patch.object(server,'script_call',mock):
   self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,200)
  self.assertEqual(mock.call_args.args[0]['records'][0]['store_name'],'부평깡통시장 · 점포명 미상')
 def test_unknown_and_mismatched_markets_are_rejected(self):
  for r in self.payload['records']:r.update(store_id='manual-market-invented',store_source='manual',store_name='Fake',market_code='invented')
  self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,422)
  self.payload['records'][0]['market_code']='a51010013'
  self.assertEqual(self.c.post('/api/submit',json=self.payload).status_code,422)
 def test_cross_origin(self):
  self.assertEqual(self.c.post('/api/submit',json=self.payload,headers={'Origin':'https://evil.example'}).status_code,403)
 def test_recommendations_still_exclude_pork(self):
  r=self.c.post('/api/recommend',json={'form':'hot','spice':0,'base':'meat','texture':'soft','drink':'no','restrictions':['no_pork'],'language':'zh'}).json()
  self.assertNotIn('dwaeji-gukbap',[i['food_id'] for i in r['needs_confirmation']])
if __name__=='__main__':unittest.main()


