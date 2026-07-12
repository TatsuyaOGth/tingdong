from app.providers.pinyin_pypinyin import PypinyinGenerator


def test_basic_tone_marks():
    gen = PypinyinGenerator()
    assert gen.to_pinyin("你好") == "nǐ hǎo"


def test_punctuation_is_attached():
    gen = PypinyinGenerator()
    result = gen.to_pinyin("你周末有什么打算？")
    assert result.endswith("?")
    assert " ?" not in result


def test_dictionary_overrides_pypinyin():
    # 「重庆」の 重 は zhòng と誤読されうる多音字（仕様5.3の例）
    gen = PypinyinGenerator([("重庆", "Chóngqìng")])
    assert "Chóngqìng" in gen.to_pinyin("我去重庆了")


def test_dictionary_longest_match_wins():
    gen = PypinyinGenerator([("银", "yín"), ("银行", "yínháng")])
    result = gen.to_pinyin("去银行")
    assert "yínháng" in result


def test_no_dictionary_match_falls_back():
    gen = PypinyinGenerator([("重庆", "Chóngqìng")])
    assert gen.to_pinyin("你好") == "nǐ hǎo"
