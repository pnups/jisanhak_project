import itertools
import sys
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server


# Expected menu classifications for the choices as labelled on the survey.
OPTIONS = {
    'form': {
        'cold': ('milmyeon',),
        'hot': ('jaecheopguk', 'dwaeji-gukbap', 'busan-eomuk', 'multteok-yubu', 'gupo-guksu', 'busan-wandang'),
        'dry': ('jobang-nakji', 'ssiat-hotteok', 'dongnae-pajeon', 'bibim-dangmyeon'),
    },
    'spice': {
        0: ('ssiat-hotteok', 'jaecheopguk', 'dwaeji-gukbap', 'dongnae-pajeon', 'busan-eomuk', 'multteok-yubu', 'gupo-guksu', 'busan-wandang'),
        1: ('milmyeon', 'bibim-dangmyeon'),
        2: ('jobang-nakji',),
    },
    'base': {
        'meat': ('dwaeji-gukbap',),
        'seafood': ('jobang-nakji', 'jaecheopguk', 'dongnae-pajeon', 'busan-eomuk'),
        'wheat': ('milmyeon', 'ssiat-hotteok', 'gupo-guksu', 'busan-wandang'),
        'starch': ('busan-eomuk', 'multteok-yubu', 'bibim-dangmyeon'),
    },
    'texture': {
        'soft': ('jaecheopguk', 'dwaeji-gukbap', 'busan-wandang'),
        'noodles': ('milmyeon', 'bibim-dangmyeon', 'gupo-guksu'),
        'chewy': ('jobang-nakji', 'milmyeon', 'busan-eomuk', 'multteok-yubu'),
        'panfried': ('dongnae-pajeon',),
        'sweet': ('ssiat-hotteok',),
    },
}
ALL_MEALS = set().union(*OPTIONS['form'].values())


class RecommendationTests(unittest.TestCase):
    def test_all_taste_and_drink_choices(self):
        for values in itertools.product(*[(*opts, 'any') for opts in OPTIONS.values()]):
            choices = dict(zip(OPTIONS, values))
            eligible = ALL_MEALS.copy()
            for key, value in choices.items():
                if value != 'any':
                    eligible.intersection_update(OPTIONS[key][value])
            for drink, adult in [('yes', True), ('yes', False), ('no', True), ('food', True)]:
                with self.subTest(**choices, drink=drink, adult=adult):
                    response = server.recommend(server.Answers(**choices, drink=drink, adult=adult))
                    ids = [item['food_id'] for item in response['recommendations']]
                    self.assertTrue(set(ids) <= eligible)
                    self.assertEqual(len(set(ids)), min(3, len(eligible)))
                    self.assertEqual(response['needs_confirmation'], [])
                    self.assertEqual([i['food_id'] for i in response['drink_pairings']],
                                     ['sanseong-makgeolli'] if eligible and drink == 'yes' and adult else [])

    def request(self, **choices):
        answers = dict(form='any', spice='any', base='any', texture='any', drink='yes', adult=True)
        response = TestClient(server.app).post('/api/recommend', json={**answers, **choices})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_empty_then_explicitly_broaden_tastes(self):
        choices = dict(form='cold', spice=1, base='meat', texture='soft', other='ask the restaurant')
        result = self.request(**choices)
        self.assertTrue(result['can_broaden_tastes'])
        self.assertFalse(result['recommendations'] or result['needs_confirmation'] or result['drink_pairings'])
        broadened = self.request(**{**choices, 'base': 'any', 'texture': 'any'})
        self.assertFalse(broadened['recommendations'])
        self.assertEqual([r['food_id'] for r in broadened['needs_confirmation']], ['milmyeon'])
        self.assertFalse(self.request(**choices, allergies=['wheat'])['can_broaden_tastes'])

    def test_dietary_conditions_on_both_lists(self):
        cases = [
            (dict(form='cold', restrictions=['no_meat']), 'milmyeon'),
            (dict(form='cold', restrictions=['vegan']), 'milmyeon'),
            (dict(form='hot', base='meat', restrictions=['no_pork']), 'dwaeji-gukbap'),
            (dict(base='seafood', restrictions=['no_seafood']), 'busan-eomuk'),
            (dict(texture='panfried', allergies=['egg']), 'dongnae-pajeon'),
            (dict(texture='sweet', allergies=['nuts']), 'ssiat-hotteok'),
            (dict(form='cold', allergies=['seeds']), 'milmyeon'),
            (dict(base='starch', allergies=['soy']), 'multteok-yubu'),
            (dict(form='hot', base='wheat', allergies=['fish']), 'gupo-guksu'),
            (dict(form='dry', allergies=['shellfish']), 'jobang-nakji'),
            (dict(allergies=['wheat']), 'sanseong-makgeolli'),
            (dict(restrictions=['no_alcohol']), 'sanseong-makgeolli'),
        ]
        for choices, excluded in cases:
            with self.subTest(**choices):
                result = self.request(**choices)
                self.assertEqual(result['recommendations'], [])
                for item in result['needs_confirmation'] + result['drink_pairings']:
                    self.assertNotEqual(item['food_id'], excluded)
                    self.assertEqual(item['dietary_status'], 'needs_confirmation')
        halal = self.request(restrictions=['halal'])
        self.assertFalse(halal['recommendations'] or halal['needs_confirmation'] or halal['drink_pairings'])
